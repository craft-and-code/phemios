//! Native-only credential codec and refresh before accessing the user's collection.
use super::{TOKEN_URL, request_tokens, token_agent, valid_client_id, valid_token};
use crate::{federation::Source, network::Client, private_documents};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use ring::digest::{SHA256, digest};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::time::{SystemTime, UNIX_EPOCH};

const COLLECTION_SCOPES: &str = "user.read collection.read";
pub(super) const CATALOGUE_SCOPES: &str =
    "user.read collection.read search.read recommendations.read";
pub(super) const SCOPES: &str =
    "user.read collection.read search.read recommendations.read entitlements.read";
const INVALID: &str = "Session TIDAL enregistrée illisible.";
/// Terminal OAuth refusal requiring a new user grant.
pub const RECONNECT: &str = "La session TIDAL a expiré. Reconnectez votre compte.";

fn now() -> Result<u64, String> {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|duration| duration.as_secs())
        .map_err(|_| "Horloge de la session TIDAL indisponible.".into())
}

/// Derive an opaque Keychain selector from the same exact owner used by private documents.
pub fn keychain_account(source: Source, client: &Client) -> Result<String, String> {
    let owner = private_documents::owner(source, client)?.to_string();
    Ok(URL_SAFE_NO_PAD.encode(digest(&SHA256, owner.as_bytes()).as_ref()))
}

/// OAuth credentials for the local secure store and explicit native TIDAL calls.
#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct CollectionSession {
    client_id: String,
    access_token: String,
    refresh_token: String,
    expires_at: u64,
    #[serde(default)]
    catalogue: bool,
    #[serde(default)]
    entitlements: bool,
}

impl CollectionSession {
    pub(super) fn from_grant(
        client_id: String,
        response: &Value,
        old_refresh: Option<&str>,
    ) -> Result<Self, String> {
        let refresh = match response.get("refresh_token") {
            Some(value) => value.as_str(),
            None => old_refresh,
        }
        .filter(|value| valid_token(value))
        .ok_or("TIDAL n’a pas fourni de jeton de renouvellement.")?;
        let access = response["access_token"]
            .as_str()
            .filter(|value| valid_token(value))
            .ok_or(INVALID)?;
        let seconds = response["expires_in"].as_u64().ok_or(INVALID)?;
        Ok(Self {
            client_id,
            access_token: access.into(),
            refresh_token: refresh.into(),
            expires_at: now()?.checked_add(seconds).ok_or(INVALID)?,
            catalogue: false,
            entitlements: false,
        })
    }

    /// Decode only the native Keychain entry. An unreadable entry is left intact.
    pub fn open(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > 32 * 1024 {
            return Err(INVALID.into());
        }
        let stored: Self = serde_json::from_slice(bytes).map_err(|_| INVALID)?;
        if !valid_client_id(&stored.client_id)
            || !valid_token(&stored.access_token)
            || !valid_token(&stored.refresh_token)
            || stored.expires_at == 0
        {
            return Err(INVALID.into());
        }
        Ok(stored)
    }

    /// Encode only for immediate native Keychain publication. This document is never a bridge response.
    pub fn private_bytes(&self) -> Result<Vec<u8>, String> {
        serde_json::to_vec(self).map_err(|_| INVALID.into())
    }

    /// Replace an expiring or explicitly rejected grant; the caller must publish rotation before use.
    pub fn refresh(&mut self, force: bool) -> Result<bool, String> {
        if !force && self.expires_at > now()?.saturating_add(60) {
            return Ok(false);
        }
        self.renew(&token_agent(), TOKEN_URL).map(|()| true)
    }

    fn renew(&mut self, agent: &ureq::Agent, endpoint: &str) -> Result<(), String> {
        let response = request_tokens(
            agent,
            endpoint,
            [
                ("grant_type", "refresh_token"),
                ("refresh_token", self.refresh_token.as_str()),
                ("client_id", self.client_id.as_str()),
            ],
            if self.catalogue {
                CATALOGUE_SCOPES
            } else {
                COLLECTION_SCOPES
            },
            |_| RECONNECT.into(),
        )?;
        let mut next =
            Self::from_grant(self.client_id.clone(), &response, Some(&self.refresh_token))?;
        next.catalogue = self.catalogue;
        next.entitlements = self.entitlements && includes_entitlements(&response);
        *self = next;
        Ok(())
    }

    pub(super) fn enable_catalogue(mut self, response: &Value) -> Self {
        self.catalogue = true;
        self.entitlements = includes_entitlements(response);
        self
    }

    pub(super) fn has_catalogue(&self) -> bool {
        self.catalogue
    }

    pub(super) fn has_entitlements(&self) -> bool {
        self.entitlements
    }

    pub(super) fn authenticated_get(
        &self,
        agent: &ureq::Agent,
        url: &str,
    ) -> Result<ureq::http::Response<ureq::Body>, ureq::Error> {
        agent
            .get(url)
            .header("Accept", "application/vnd.api+json")
            .header("Authorization", &format!("Bearer {}", self.access_token()))
            .call()
    }

    /// Public application identifier from the approved OAuth grant.
    pub fn client_id(&self) -> &str {
        &self.client_id
    }

    pub(super) fn access_token(&self) -> &str {
        &self.access_token
    }
}

// RFC 6749: omitting scope means that the requested scope (or the grant on refresh) is unchanged.
fn includes_entitlements(response: &Value) -> bool {
    response.get("scope").is_none_or(|scope| {
        scope.as_str().is_some_and(|s| {
            s.split_ascii_whitespace()
                .any(|name| name == "entitlements.read")
        })
    })
}

#[cfg(test)]
#[path = "collection_tests.rs"]
mod tests;

//! Explicit account rights from the TIDAL-hosted JSON:API, independently of the album Embed.
use super::{CollectionSession, token_agent};
use serde::Serialize;
use serde_json::Value;
use url::Url;

const API: &str = "https://openapi.tidal.com/v2/";
const INVALID: &str = "Réponse des droits TIDAL invalide.";
const UNREACHABLE: &str = "Impossible de vérifier les droits auprès de TIDAL.";

/// Music and DJ describe only features TIDAL reported for this user. They do not qualify an app for playback.
#[derive(Debug, PartialEq, Eq, Serialize)]
#[serde(tag = "status", rename_all = "camelCase")]
pub enum Entitlements {
    /// A stored grant predates the optional permission, or the user declined it.
    ConsentRequired,
    /// The API does not expose this resource for this grant or has retired it.
    Unavailable,
    /// Features explicitly listed by the authorized provider resource.
    Reported {
        /// MUSIC account entitlement reported by TIDAL.
        music: bool,
        /// DJ add-on entitlement reported by TIDAL.
        dj: bool,
    },
}

enum Resource {
    Data(Value),
    Unauthorized,
    Unavailable,
}

impl CollectionSession {
    /// Read the account's own MUSIC/DJ flags on request. None allows one native bearer refresh.
    pub fn entitlements(&self) -> Result<Option<Entitlements>, String> {
        self.read_entitlements(&token_agent(), &Url::parse(API).map_err(|_| INVALID)?)
    }

    fn read_entitlements(
        &self,
        agent: &ureq::Agent,
        base: &Url,
    ) -> Result<Option<Entitlements>, String> {
        if !self.has_entitlements() {
            return Ok(Some(Entitlements::ConsentRequired));
        }
        // The historical SDK specifies an actual user ID. Only /users/{id} documents the "me" alias.
        let me = base.join("users/me").map_err(|_| INVALID)?;
        let user = match self.rights_resource(agent, &me)? {
            Resource::Unauthorized => return Ok(None),
            Resource::Unavailable => return Ok(Some(Entitlements::Unavailable)),
            Resource::Data(doc) => doc,
        };
        let user = &user["data"];
        let id = user["id"]
            .as_str()
            .filter(|id| {
                !id.is_empty()
                    && id.len() <= 256
                    && !matches!(*id, "." | "..")
                    && !id.chars().any(char::is_control)
                    && user["type"] == "users"
            })
            .ok_or(INVALID)?;
        let mut url = base.join("userEntitlements/").map_err(|_| INVALID)?;
        url.path_segments_mut()
            .map_err(|_| INVALID)?
            .pop_if_empty()
            .push(id);
        match self.rights_resource(agent, &url)? {
            Resource::Unauthorized => Ok(None),
            Resource::Unavailable => Ok(Some(Entitlements::Unavailable)),
            Resource::Data(doc) => project(&doc, id).map(Some),
        }
    }

    fn rights_resource(&self, agent: &ureq::Agent, url: &Url) -> Result<Resource, String> {
        let mut response = self
            .authenticated_get(agent, url.as_str())
            .map_err(|_| UNREACHABLE)?;
        match response.status().as_u16() {
            200 => {}
            401 => return Ok(Resource::Unauthorized),
            403 | 404 | 410 => return Ok(Resource::Unavailable),
            429 => return Err("Limite TIDAL atteinte. Réessayez dans quelques instants.".into()),
            _ => return Err(UNREACHABLE.into()),
        }
        let bytes = response
            .body_mut()
            .with_config()
            .limit(64 * 1024)
            .read_to_vec()
            .map_err(|_| INVALID)?;
        serde_json::from_slice(&bytes)
            .map(Resource::Data)
            .map_err(|_| INVALID.into())
    }
}

fn project(doc: &Value, id: &str) -> Result<Entitlements, String> {
    let resource = &doc["data"];
    if resource["type"] != "userEntitlements" || resource["id"] != id {
        return Err(INVALID.into());
    }
    let flags = resource["attributes"]["entitlements"]
        .as_array()
        .ok_or(INVALID)?;
    let (mut music, mut dj) = (false, false);
    for value in flags {
        match value.as_str().filter(|s| !s.is_empty()).ok_or(INVALID)? {
            "MUSIC" => music = true,
            "DJ" => dj = true,
            _ => {}
        }
    }
    Ok(Entitlements::Reported { music, dj })
}

#[cfg(test)]
#[path = "entitlements_tests.rs"]
mod tests;

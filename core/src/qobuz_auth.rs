//! User-initiated browser sign-in for the Qobuz private API on desktop.

use crate::oauth_loopback;
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use serde::{Deserialize, Serialize};
use std::{
    io::ErrorKind,
    net::TcpListener,
    time::{Duration, Instant},
};
use url::Url;

const LOOPBACK: &str = "127.0.0.1:18476";
const AUTH: &str = "https://www.qobuz.com/signin/oauth";
const EXCHANGE: &str = "https://www.qobuz.com/api.json/0.2/oauth/callback";
const LIMIT: u64 = 32 * 1024;
const CANCELLED: &str = "Connexion Qobuz annulée.";
const DENIED: &str = "Autorisation Qobuz refusée ou annulée.";
const INVALID_GRANT: &str = "Réponse de connexion Qobuz invalide.";
const CALLBACK_ERROR: &str = "Le retour de connexion Qobuz est indisponible.";

fn opaque(value: &str, max: usize) -> bool {
    !value.is_empty() && value.len() <= max && value.bytes().all(|b| b.is_ascii_graphic())
}

/// Accept a bounded decimal application identifier issued by Qobuz.
pub fn valid_app_id(value: &str) -> bool {
    !value.is_empty() && value.len() <= 32 && value.bytes().all(|b| b.is_ascii_digit())
}

/// Accept a bounded authorization key provided specifically for this application.
pub fn valid_private_key(value: &str) -> bool {
    opaque(value, 256)
}

fn authorization(app_id: &str) -> Result<(Url, String), String> {
    let mut nonce = [0; 32];
    getrandom::fill(&mut nonce).map_err(|_| "Générateur sécurisé indisponible.")?;
    // This provider doesn't document an echoed state parameter. Bind the callback to this
    // browser invocation through the exact, unpredictable path supplied as its redirect URL.
    let path = format!("/oauth/qobuz/callback/{}", URL_SAFE_NO_PAD.encode(nonce));
    let mut url = Url::parse(AUTH).map_err(|_| CALLBACK_ERROR)?;
    url.query_pairs_mut()
        .append_pair("ext_app_id", app_id)
        .append_pair("redirect_url", &format!("http://{LOOPBACK}{path}"));
    Ok((url, path))
}

fn callback(request: &[u8], path: &str) -> Option<Result<String, String>> {
    let query = oauth_loopback::query(request, LOOPBACK, path)?;
    let (mut code, mut error) = (None, None);
    for (key, value) in url::form_urlencoded::parse(query.as_bytes()) {
        let slot = match key.as_ref() {
            "code" | "code_autorisation" => &mut code,
            "error" => &mut error,
            _ => continue,
        };
        if slot.replace(value).is_some() {
            return None;
        }
    }
    match (code, error) {
        (Some(code), None) if opaque(&code, 2048) => Some(Ok(code.into_owned())),
        (None, Some(_)) => Some(Err(DENIED.into())),
        _ => None,
    }
}

/// Verified native grant. Its contents belong in the OS credential store, outside IPC.
pub struct QobuzSession(StoredSession);

#[derive(Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
struct StoredSession {
    app_id: String,
    user_id: u64,
    token: String,
}

#[derive(Deserialize)]
struct Grant {
    token: String,
    user_id: serde_json::Value,
}

impl QobuzSession {
    fn validate(stored: StoredSession) -> Result<Self, String> {
        if !valid_app_id(&stored.app_id) || stored.user_id == 0 || !opaque(&stored.token, 8192) {
            return Err(INVALID_GRANT.into());
        }
        Ok(Self(stored))
    }

    fn from_grant(app_id: &str, bytes: &[u8]) -> Result<Self, String> {
        let grant: Grant = serde_json::from_slice(bytes).map_err(|_| INVALID_GRANT)?;
        let id = grant.user_id;
        let user_id = id
            .as_u64()
            .or_else(|| id.as_str()?.parse().ok())
            .ok_or(INVALID_GRANT)?;
        Self::validate(StoredSession {
            app_id: app_id.into(),
            user_id,
            token: grant.token,
        })
    }

    /// Application identity bound to this grant, for validating the native store namespace.
    pub fn app_id(&self) -> &str {
        &self.0.app_id
    }

    /// Encode only the grant for the OS credential store. Never log or send these bytes to a view.
    pub fn private_bytes(&self) -> Result<Vec<u8>, String> {
        serde_json::to_vec(&self.0).map_err(|_| INVALID_GRANT.into())
    }

    /// Reopen and validate a bounded grant previously saved in the native credential store.
    pub fn open(bytes: &[u8]) -> Result<Self, String> {
        if bytes.len() > LIMIT as usize {
            return Err(INVALID_GRANT.into());
        }
        let stored = serde_json::from_slice(bytes).map_err(|_| INVALID_GRANT)?;
        Self::validate(stored)
    }
}

fn exchange(
    endpoint: &str,
    app_id: &str,
    private_key: &str,
    code: &str,
) -> Result<QobuzSession, String> {
    let agent: ureq::Agent = ureq::Agent::config_builder()
        .max_redirects(0)
        .proxy(None)
        .http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(12)))
        .build()
        .into();
    // Qobuz's external-code route specifies GET. Never propagate this URL or HTTP errors.
    let mut response = agent
        .get(endpoint)
        .query("code", code)
        .query("private_key", private_key)
        .header("X-App-Id", app_id)
        .header("Accept", "application/json")
        .call()
        .map_err(|_| "Impossible de joindre le service de connexion Qobuz.")?;
    match response.status().as_u16() {
        200 => {}
        400 | 401 | 403 => return Err(DENIED.into()),
        429 => {
            return Err("Qobuz reçoit trop de demandes. Réessayez dans quelques instants.".into());
        }
        _ => return Err("Le service de connexion Qobuz est indisponible.".into()),
    }
    let bytes = response
        .body_mut()
        .with_config()
        .limit(LIMIT)
        .read_to_vec()
        .map_err(|_| INVALID_GRANT)?;
    QobuzSession::from_grant(app_id, &bytes)
}

/// Bind loopback before opening the system browser. Only an explicit, uncancelled authorization
/// creates a grant. The UI never sees the authorization key, callback code, or account token.
pub fn connect(
    app_id: &str,
    private_key: &str,
    cancelled: impl Fn() -> bool,
) -> Result<QobuzSession, String> {
    if !valid_app_id(app_id) || !valid_private_key(private_key) {
        return Err("Configuration de connexion Qobuz invalide.".into());
    }
    if cancelled() {
        return Err(CANCELLED.into());
    }
    let listener = TcpListener::bind(LOOPBACK)
        .map_err(|_| "Le port local de connexion Qobuz est indisponible.")?;
    listener.set_nonblocking(true).map_err(|_| CALLBACK_ERROR)?;
    let (url, path) = authorization(app_id)?;
    crate::external_links::open_browser(url.as_str())?;
    let deadline = Instant::now() + Duration::from_secs(180);
    loop {
        if cancelled() {
            return Err(CANCELLED.into());
        }
        if Instant::now() >= deadline {
            return Err(
                "Qobuz n’a pas renvoyé d’autorisation. Vérifiez l’adresse de retour.".into(),
            );
        }
        match listener.accept() {
            Ok((stream, _)) => {
                if let Some(reply) = oauth_loopback::read(stream, |head| callback(head, &path)) {
                    let code = reply?;
                    drop(listener);
                    if cancelled() {
                        return Err(CANCELLED.into());
                    }
                    let result = exchange(EXCHANGE, app_id, private_key, &code);
                    return if cancelled() {
                        Err(CANCELLED.into())
                    } else {
                        result
                    };
                }
            }
            Err(error) if error.kind() == ErrorKind::WouldBlock => {
                std::thread::sleep(Duration::from_millis(40))
            }
            Err(error) if error.kind() == ErrorKind::Interrupted => {}
            Err(_) => return Err(CALLBACK_ERROR.into()),
        }
    }
}

#[cfg(test)]
#[path = "qobuz_auth_tests.rs"]
mod tests;

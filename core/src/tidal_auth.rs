//! One explicit native TIDAL consent test using Authorization Code with PKCE.

use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use ring::digest::{SHA256, digest};
use serde_json::Value;
use std::{
    io::ErrorKind,
    net::TcpListener,
    time::{Duration, Instant},
};
use url::Url;

mod albums;
mod callback;
mod collection;
mod entitlements;
pub use albums::{AlbumPage, CatalogueQuery};
pub use collection::{CollectionSession, RECONNECT, keychain_account};
pub use entitlements::Entitlements;

const AUTH_URL: &str = "https://login.tidal.com/authorize";
const TOKEN_URL: &str = "https://auth.tidal.com/v1/oauth2/token";
const LOOPBACK: &str = "127.0.0.1:18475";
const PATH: &str = "/oauth/tidal/callback";
const REDIRECT: &str = "http://127.0.0.1:18475/oauth/tidal/callback";
const SCOPE: &str = "user.read";
const CANCELLED: &str = "Test de connexion TIDAL annulé.";

struct Login {
    client_id: String,
    state: String,
    verifier: String,
    scope: &'static str,
}

fn nonce() -> Result<String, String> {
    let mut bytes = [0; 32];
    getrandom::fill(&mut bytes).map_err(|_| "Générateur sécurisé indisponible.")?;
    Ok(URL_SAFE_NO_PAD.encode(bytes))
}

fn challenge(verifier: &str) -> String {
    URL_SAFE_NO_PAD.encode(digest(&SHA256, verifier.as_bytes()).as_ref())
}

impl Login {
    fn new(client_id: String) -> Result<Self, String> {
        if !valid_client_id(&client_id) {
            return Err("Client ID TIDAL invalide.".into());
        }
        Ok(Self {
            client_id,
            state: nonce()?,
            verifier: nonce()?,
            scope: SCOPE,
        })
    }

    fn authorization_url(&self) -> Result<Url, String> {
        let mut url = Url::parse(AUTH_URL).map_err(|_| "Adresse de connexion TIDAL invalide.")?;
        url.query_pairs_mut().extend_pairs([
            ("response_type", "code"),
            ("client_id", self.client_id.as_str()),
            ("redirect_uri", REDIRECT),
            ("scope", self.scope),
            ("code_challenge_method", "S256"),
            ("code_challenge", &challenge(&self.verifier)),
            ("state", self.state.as_str()),
        ]);
        Ok(url)
    }

    #[cfg(test)]
    fn exchange(&self, agent: &ureq::Agent, endpoint: &str, code: &str) -> Result<(), String> {
        self.tokens(agent, endpoint, code).map(|_| ())
    }

    fn tokens(&self, agent: &ureq::Agent, endpoint: &str, code: &str) -> Result<Value, String> {
        request_tokens(
            agent,
            endpoint,
            [
                ("grant_type", "authorization_code"),
                ("client_id", self.client_id.as_str()),
                ("redirect_uri", REDIRECT),
                ("code_verifier", self.verifier.as_str()),
                ("code", code),
            ],
            if self.scope == collection::SCOPES {
                collection::CATALOGUE_SCOPES
            } else {
                self.scope
            },
            std::convert::identity,
        )
    }
}

/// Optional public OAuth application ID injected by the distributor at build time.
pub fn configured_client_id() -> Option<&'static str> {
    option_env!("PHEMIOS_TIDAL_CLIENT_ID")
        .map(str::trim)
        .filter(|value| valid_client_id(value))
}

/// Read only the public application ID from a local configuration document, without shell evaluation.
pub fn client_id_from_config(contents: &str) -> Option<&str> {
    let mut lines = contents
        .lines()
        .map(str::trim)
        .filter(|line| !line.is_empty() && !line.starts_with('#'));
    let line = lines.next()?;
    let (key, value) = line
        .strip_prefix("export ")
        .unwrap_or(line)
        .split_once('=')?;
    if key.trim() != "PHEMIOS_TIDAL_CLIENT_ID" || lines.next().is_some() {
        return None;
    }
    let value = value.trim();
    let unquoted = ['\'', '"']
        .into_iter()
        .find_map(|quote| value.strip_prefix(quote)?.strip_suffix(quote))
        .unwrap_or(value);
    (unquoted != "CLIENT_ID" && valid_client_id(unquoted)).then_some(unquoted)
}

fn valid_client_id(value: &str) -> bool {
    !value.is_empty()
        && value.len() <= 128
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"-._~".contains(&b))
}

fn request_tokens<const N: usize>(
    agent: &ureq::Agent,
    endpoint: &str,
    form: [(&str, &str); N],
    scopes: &str,
    on_refusal: fn(String) -> String,
) -> Result<Value, String> {
    let mut response = agent
        .post(endpoint)
        .header("Accept", "application/json")
        .send_form(form)
        .map_err(|_| "Impossible de joindre le service de connexion TIDAL.")?;
    match response.status().as_u16() {
        200 => {}
        400 | 401 | 403 => {
            return Err(on_refusal(
                "TIDAL a refusé l’échange d’autorisation.".into(),
            ));
        }
        _ => return Err("Le service de connexion TIDAL est indisponible.".into()),
    }
    let bytes = response
        .body_mut()
        .with_config()
        .limit(32 * 1024)
        .read_to_vec()
        .map_err(|_| "Réponse de connexion TIDAL illisible.")?;
    let value: Value =
        serde_json::from_slice(&bytes).map_err(|_| "Réponse de connexion TIDAL invalide.")?;
    if !value["token_type"]
        .as_str()
        .is_some_and(|kind| kind.eq_ignore_ascii_case("bearer"))
        || !value["access_token"].as_str().is_some_and(valid_token)
        || !value["expires_in"]
            .as_u64()
            .is_some_and(|seconds| seconds > 0)
    {
        return Err("Réponse de connexion TIDAL invalide.".into());
    }
    if let Some(granted) = value.get("scope") {
        let granted = granted
            .as_str()
            .ok_or("Réponse de connexion TIDAL invalide.")?;
        if let Some(missing) = scopes.split_ascii_whitespace().find(|scope| {
            !granted
                .split_ascii_whitespace()
                .any(|value| value == *scope)
        }) {
            let message = if scopes == SCOPE {
                "TIDAL n’a pas accordé l’accès au profil.".into()
            } else {
                format!(
                    "TIDAL n’a pas accordé la permission {missing}. Vérifiez-la dans le portail développeur."
                )
            };
            return Err(on_refusal(message));
        }
    }
    Ok(value)
}

fn valid_token(value: &str) -> bool {
    !value.is_empty() && value.len() <= 12 * 1024 && value.bytes().all(|b| b.is_ascii_graphic())
}

fn token_agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .max_redirects(0)
        .proxy(None)
        .http_status_as_error(false)
        .timeout_global(Some(Duration::from_secs(12)))
        .build()
        .into()
}

/// Own one short-lived loopback listener and its unaffiliated OAuth login.
pub struct ConnectionTest {
    login: Login,
    listener: TcpListener,
}

impl ConnectionTest {
    /// Listen only on the exact loopback address registered in the developer portal.
    pub fn bind(client_id: String) -> Result<Self, String> {
        let login = Login::new(client_id)?;
        let listener = TcpListener::bind(LOOPBACK)
            .map_err(|_| "Le port local du test TIDAL est indisponible.")?;
        listener
            .set_nonblocking(true)
            .map_err(|_| "Le retour de connexion TIDAL est indisponible.")?;
        Ok(Self { listener, login })
    }

    /// Open the official consent page and confirm the token exchange. The caller receives no token.
    pub fn run(self, cancelled: impl Fn() -> bool) -> Result<(), String> {
        self.authorize(cancelled).map(|_| ())
    }

    /// Request the additional read-only collection scope and create a native credential.
    pub fn run_collection(
        mut self,
        cancelled: impl Fn() -> bool,
    ) -> Result<CollectionSession, String> {
        self.login.scope = collection::SCOPES;
        let (login, response) = self.authorize(cancelled)?;
        CollectionSession::from_grant(login.client_id, &response, None)
            .map(|session| session.enable_catalogue(&response))
    }

    fn authorize(self, cancelled: impl Fn() -> bool) -> Result<(Login, Value), String> {
        if cancelled() {
            return Err(CANCELLED.into());
        }
        crate::external_links::open_browser(self.login.authorization_url()?.as_str())?;
        let code = Self::wait(self.listener, &self.login.state, &cancelled)?;
        if cancelled() {
            return Err(CANCELLED.into());
        }
        let result = self.login.tokens(&token_agent(), TOKEN_URL, &code);
        if cancelled() {
            return Err(CANCELLED.into());
        }
        Ok((self.login, result?))
    }

    fn wait(
        listener: TcpListener,
        state: &str,
        cancelled: impl Fn() -> bool,
    ) -> Result<String, String> {
        let deadline = Instant::now() + Duration::from_secs(180);
        while Instant::now() < deadline && !cancelled() {
            match listener.accept() {
                Ok((stream, _)) => {
                    if let Some(reply) = callback::read(stream, state) {
                        return reply;
                    }
                }
                Err(error) if error.kind() == ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(40));
                }
                Err(error) if error.kind() == ErrorKind::Interrupted => {}
                Err(_) => return Err("Le retour de connexion TIDAL est indisponible.".into()),
            }
        }
        if cancelled() {
            Err(CANCELLED.into())
        } else {
            Err("TIDAL n’a pas renvoyé d’autorisation. Vérifiez l’adresse de retour dans le portail.".into())
        }
    }
}

#[cfg(test)]
#[path = "tidal_auth_tests.rs"]
mod tests;

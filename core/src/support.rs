//! The relay is supplied at build time; IPC cannot change its destination.
use crate::podcast::PublicResolver;
use serde_json::Value;
use std::time::Duration;
use ureq::unversioned::transport::DefaultConnector;

const RELAY: Option<&str> = option_env!("PHEMIOS_SUPPORT_URL");
const MAX_BODY: usize = 256 * 1024;

fn relay() -> Option<url::Url> {
    let url = url::Url::parse(RELAY?).ok()?;
    let host = url.domain()?;
    (url.scheme() == "https"
        && url.port().is_none()
        && host.contains('.')
        && url.username().is_empty()
        && url.password().is_none()
        && url.query().is_none()
        && url.fragment().is_none()
        && url.path() == "/ticket")
        .then_some(url)
}

/// Whether this build has a valid support relay configured.
pub fn available() -> bool {
    relay().is_some()
}

/// Send one explicit submission. Success requires the relay's matching receipt.
pub fn send(body: &str) -> Result<(), String> {
    let url = relay().ok_or("L’envoi au support n’est pas configuré.")?;
    if body.len() > MAX_BODY {
        return Err("Le ticket dépasse 256 Kio.".into());
    }
    let value: Value = serde_json::from_str(body).map_err(|_| "Ticket de support invalide.")?;
    let id = value["id"]
        .as_str()
        .filter(|id| id.len() == 36)
        .ok_or("Ticket de support invalide.")?;
    let config = ureq::Agent::config_builder()
        .max_redirects(0)
        .proxy(None)
        .timeout_global(Some(Duration::from_secs(25)))
        .build();
    let agent = ureq::Agent::with_parts(config, DefaultConnector::default(), PublicResolver);
    let mut response = agent
        .post(url.as_str())
        .header("Content-Type", "application/json")
        .send(body)
        .map_err(|error| match error {
            ureq::Error::StatusCode(429) => "Trop de demandes. Réessayez dans une minute.",
            _ => "Envoi du ticket indisponible. Réessayez ou téléchargez le rapport.",
        })?;
    let bytes = response
        .body_mut()
        .with_config()
        .limit(2048)
        .read_to_vec()
        .map_err(|_| "Accusé de réception du support invalide.")?;
    let receipt: Value =
        serde_json::from_slice(&bytes).map_err(|_| "Accusé de réception du support invalide.")?;
    if receipt["id"].as_str() != Some(id) {
        return Err("Accusé de réception du support invalide.".into());
    }
    Ok(())
}

//! Apple sharing links resolve only through the fixed public iTunes lookup endpoint.
use super::{FeedClient, feed_address};
use serde_json::Value;
use std::{
    io::ErrorKind,
    time::{Duration, Instant},
};
use url::Url;

pub(super) fn lookup_address(value: &str) -> Result<(u64, String), String> {
    feed_address(value)?;
    let url = Url::parse(value).map_err(|_| "Lien Apple Podcasts invalide.")?;
    if url.scheme() != "https"
        || url.host_str() != Some("podcasts.apple.com")
        || url.port().is_some_and(|port| port != 443)
    {
        return Err("Utilisez un lien HTTPS de podcasts.apple.com.".into());
    }
    let parts: Vec<_> = url.path_segments().into_iter().flatten().collect();
    let country = parts
        .first()
        .filter(|part| part.len() == 2 && part.bytes().all(|c| c.is_ascii_alphabetic()));
    let first = usize::from(country.is_some());
    if parts.get(first) != Some(&"podcast") {
        return Err("Ce lien n’identifie pas un podcast Apple.".into());
    }
    let id = parts
        .last()
        .and_then(|part| part.strip_prefix("id"))
        .filter(|id| !id.is_empty() && id.bytes().all(|c| c.is_ascii_digit()))
        .and_then(|id| id.parse::<u64>().ok())
        .filter(|id| *id > 0)
        .ok_or("Ce lien n’identifie pas un podcast Apple.")?;
    let mut lookup = format!("https://itunes.apple.com/lookup?id={id}&entity=podcast");
    if let Some(country) = country {
        lookup.push_str(&format!("&country={}", country.to_ascii_lowercase()));
    }
    Ok((id, lookup))
}

fn resolved_feed(bytes: &[u8], id: u64) -> Result<String, String> {
    let data: Value =
        serde_json::from_slice(bytes).map_err(|_| "Réponse Apple Podcasts invalide.")?;
    let rows = data
        .get("results")
        .and_then(Value::as_array)
        .ok_or("Réponse Apple Podcasts invalide.")?;
    let matches: Vec<_> = rows
        .iter()
        .filter(|row| {
            row.get("kind").and_then(Value::as_str) == Some("podcast")
                && row.get("collectionId").and_then(Value::as_u64) == Some(id)
                && row.get("trackId").and_then(Value::as_u64) == Some(id)
        })
        .collect();
    if matches.len() != 1 {
        return Err("Flux RSS introuvable pour ce podcast Apple.".into());
    }
    let feed = matches[0]
        .get("feedUrl")
        .and_then(Value::as_str)
        .ok_or("Ce podcast Apple ne fournit pas de flux RSS public.")?;
    feed_address(feed)?;
    Ok(feed.to_owned())
}

fn retryable(error: &ureq::Error) -> bool {
    match error {
        ureq::Error::StatusCode(500 | 502 | 503 | 504)
        | ureq::Error::Timeout(_)
        | ureq::Error::ConnectionFailed => true,
        ureq::Error::Io(error) => matches!(
            error.kind(),
            ErrorKind::TimedOut
                | ErrorKind::ConnectionReset
                | ErrorKind::ConnectionAborted
                | ErrorKind::BrokenPipe
                | ErrorKind::UnexpectedEof
                | ErrorKind::ConnectionRefused
                | ErrorKind::NotConnected
        ),
        _ => false,
    }
}
fn request_error(error: ureq::Error) -> String {
    match error {
        ureq::Error::StatusCode(429) => "Apple Podcasts limite les demandes (HTTP 429). Patientez avant de réessayer.".into(),
        ureq::Error::StatusCode(status) => format!("Apple Podcasts a répondu avec une erreur HTTP {status}. Réessayez plus tard ou utilisez un lien RSS."),
        ureq::Error::Timeout(_) => "Le serveur Apple Podcasts met trop de temps à répondre. Réessayez ou utilisez un lien RSS.".into(),
        ureq::Error::HostNotFound => "Impossible de trouver le serveur Apple Podcasts. Vérifiez votre connexion Internet.".into(),
        ureq::Error::Tls(_) | ureq::Error::Rustls(_) | ureq::Error::TlsRequired => "Connexion sécurisée à Apple Podcasts impossible.".into(),
        ureq::Error::BodyExceedsLimit(_) => "Réponse Apple Podcasts trop volumineuse.".into(),
        ureq::Error::Io(_) | ureq::Error::ConnectionFailed => "Connexion à Apple Podcasts impossible ou interrompue. Vérifiez votre connexion Internet.".into(),
        _ => "Réponse Apple Podcasts invalide ou connexion interrompue.".into(),
    }
}
impl FeedClient {
    /// Fixed Apple endpoints share public-address guards and one fifteen-second budget.
    /// Only temporary read failures receive one retry; refusals and TLS failures never do.
    pub(super) fn apple_json(&self, address: &str, limit: u64) -> Result<Vec<u8>, String> {
        let budget = Duration::from_secs(15);
        let deadline = Instant::now() + budget;
        let request = |timeout| {
            let mut response = self
                .agent
                .get(address)
                .header(
                    "User-Agent",
                    concat!("Phemios/", env!("CARGO_PKG_VERSION"), " (Podcast client)"),
                )
                .header("Accept", "application/json")
                .config()
                .timeout_global(Some(timeout))
                .build()
                .call()?;
            response.body_mut().with_config().limit(limit).read_to_vec()
        };
        let first = request(budget);
        let delay = Duration::from_millis(200);
        match first {
            Err(error)
                if retryable(&error)
                    && deadline.saturating_duration_since(Instant::now()) > delay =>
            {
                std::thread::sleep(delay);
                let remaining = deadline.saturating_duration_since(Instant::now());
                if remaining.is_zero() {
                    return Err(request_error(error));
                }
                request(remaining).map_err(request_error)
            }
            result => result.map_err(request_error),
        }
    }
    /// Resolve an explicit Apple show/episode share to public RSS, without following its web page.
    /// The same public-address/DNS guards and request deadline apply as for ordinary RSS.
    pub fn resolve_apple(&self, url: &str) -> Result<String, String> {
        let (id, lookup) = lookup_address(url)?;
        let bytes = self.apple_json(&lookup, 1024 * 1024)?;
        resolved_feed(&bytes, id)
    }
}
#[cfg(test)]
#[path = "podcast_apple_tests.rs"]
mod tests;

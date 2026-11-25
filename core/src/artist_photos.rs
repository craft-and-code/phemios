//! Explicit, bounded magazine illustrations from FanArt.tv and attributed Wikimedia files.
use base64::Engine;
use serde_json::{Value, json};
#[path = "artist_photo_sources.rs"]
mod sources;
#[path = "artist_wikimedia.rs"]
mod wikimedia;
#[cfg(test)]
use sources::image_url;
#[cfg(test)]
use sources::plain;
use sources::{fanart, mbid};
use std::time::{Duration, Instant};
use ureq::unversioned::transport::DefaultConnector;
const INVALID: &str = "Réponse du service de photos invalide.";
/// Fixed public hosts and public-IP DNS resolution; no caller-provided URL or credential is sent to image hosts.
#[derive(Clone)]
pub struct Client {
    agent: ureq::Agent,
}
impl Default for Client {
    fn default() -> Self {
        Self {
            agent: ureq::Agent::with_parts(
                ureq::Agent::config_builder()
                    .timeout_global(Some(Duration::from_secs(12)))
                    .max_redirects(0)
                    .proxy(None)
                    .build(),
                DefaultConnector::default(),
                crate::podcast::PublicResolver,
            ),
        }
    }
}
impl Client {
    fn json(&self, url: &str, params: &[(&str, &str)]) -> Result<Value, String> {
        let mut request = self.agent.get(url).header(
            "User-Agent",
            concat!(
                "Phemios/",
                env!("CARGO_PKG_VERSION"),
                " (https://craft-and-code.github.io/aede/; music artist PDF)"
            ),
        );
        for (key, value) in params {
            request = request.query(*key, *value);
        }
        let data = request
            .call()
            .map_err(|_| "Service de photos indisponible.")?
            .body_mut()
            .with_config()
            .limit(1024 * 1024)
            .read_to_vec()
            .map_err(|_| INVALID)?;
        serde_json::from_slice(&data).map_err(|_| INVALID.into())
    }
    /// Resolve only known artist/article identities, preserving credit and licence with every admitted photo.
    pub fn collect(
        &self,
        id: Option<&str>,
        wiki: Option<(&str, &str)>,
        key: Option<&str>,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Value, String> {
        let started = Instant::now();
        current()?;
        let mut fanart_photos = Vec::new();
        let mut wiki_photos = Vec::new();
        let mut warnings = Vec::new();
        if let (Some(id), Some(key)) = (
            id.filter(|id| mbid(id)),
            key.filter(|key| !key.is_empty() && key.len() < 1024),
        ) {
            match self
                .json(
                    &format!("https://webservice.fanart.tv/v3/music/{id}"),
                    &[("api_key", key)],
                )
                .and_then(|value| fanart(&value, id))
            {
                Ok(rows) => fanart_photos = rows,
                Err(_) => warnings.push("FanArt.tv indisponible."),
            }
        } else if id.is_some() {
            warnings.push("FanArt.tv : aucune clé configurée.");
        }
        current()?;
        if let Some((language, title)) = wiki {
            match self.wiki(language, title, &current) {
                Ok((rows, notices)) => {
                    wiki_photos = rows;
                    warnings.extend(notices);
                }
                Err(_) => warnings.push("Wikimedia Commons indisponible."),
            }
        }
        let mut candidates = Vec::new();
        for i in 0..fanart_photos.len().max(wiki_photos.len()) {
            if let Some(photo) = fanart_photos.get(i) {
                candidates.push(photo.clone());
            }
            if let Some(photo) = wiki_photos.get(i) {
                candidates.push(photo.clone());
            }
        }
        let mut photos = Vec::new();
        let mut bytes = 0;
        let mut seen = std::collections::BTreeSet::new();
        let mut digests = std::collections::BTreeSet::new();
        for candidate in candidates.into_iter().take(12) {
            current()?;
            if started.elapsed() > Duration::from_secs(60) {
                warnings.push("La recherche de photos a atteint son délai ; les photos déjà reçues sont conservées.");
                break;
            }
            if !seen.insert(candidate.url.clone()) {
                continue;
            }
            let data = self
                .agent
                .get(&candidate.url)
                .call()
                .ok()
                .and_then(|mut response| {
                    response
                        .body_mut()
                        .with_config()
                        .limit(2 * 1024 * 1024)
                        .read_to_vec()
                        .ok()
                });
            let Some(data) = data.filter(|data| {
                data.starts_with(&[0xff, 0xd8, 0xff]) || data.starts_with(b"\x89PNG\r\n\x1a\n")
            }) else {
                continue;
            };
            let digest = ring::digest::digest(&ring::digest::SHA256, &data);
            if !digests.insert(digest.as_ref().to_vec()) {
                continue;
            }
            if bytes + data.len() > 12 * 1024 * 1024 {
                continue;
            }
            bytes += data.len();
            photos.push(json!({"kind":candidate.kind,"source":candidate.source,"credit":candidate.credit,"licence":candidate.licence,"base64":base64::engine::general_purpose::STANDARD.encode(&data)}));
            if photos.len() == 6 {
                break;
            }
        }
        current()?;
        Ok(json!({"photos":photos,"warnings":warnings}))
    }
}
#[cfg(test)]
#[path = "artist_photos_tests.rs"]
mod tests;

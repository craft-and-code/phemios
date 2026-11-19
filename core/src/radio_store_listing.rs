//! Public song searches for the on-air radio presentation.
use super::FeedClient;
use serde_json::{Value, json};
use std::time::{Duration, Instant};
use url::Url;

fn normalized(text: &str) -> String {
    text.split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .to_lowercase()
}

fn listing(data: &Value, artist: &str, title: &str, album: &str) -> Option<Value> {
    let mut matches = data["results"].as_array()?.iter().filter(|row| {
        row["kind"] == "song"
            && row["artistName"]
                .as_str()
                .is_some_and(|s| normalized(s) == artist)
            && row["trackName"]
                .as_str()
                .is_some_and(|s| normalized(s) == title)
            && (album.is_empty()
                || row["collectionName"]
                    .as_str()
                    .is_some_and(|s| normalized(s) == album))
    });
    // If the station gives only artist and title, use the first exact store
    // result. Multiple releases of one song often have different covers.
    matches.find_map(|row| {
        let art = Url::parse(row["artworkUrl100"].as_str()?).ok()?;
        let link = Url::parse(row["trackViewUrl"].as_str()?).ok()?;
        if [&art, &link].iter().any(|u| {
            u.scheme() != "https"
                || u.port().is_some()
                || !u.username().is_empty()
                || u.password().is_some()
        }) || !art.host_str()?.ends_with(".mzstatic.com")
            || !matches!(link.host_str()?, "music.apple.com" | "itunes.apple.com")
        {
            return None;
        }
        Some(json!({"artwork":art.as_str(),"url":link.as_str()}))
    })
}

impl FeedClient {
    /// Match an exact artist and song, with an optional release and an explicit storefront.
    pub fn song_listing(
        &mut self,
        artist: &str,
        title: &str,
        album: &str,
        country: &str,
    ) -> Result<Option<Value>, String> {
        if [artist, title].iter().any(|s| s.trim().is_empty())
            || [artist, title, album]
                .iter()
                .any(|s| s.len() > 1024 || s.chars().any(char::is_control))
            || country.len() != 2
            || !country.bytes().all(|c| c.is_ascii_alphabetic())
        {
            return Ok(None);
        }
        let mut url = Url::parse("https://itunes.apple.com/search")
            .map_err(|_| "Adresse iTunes invalide.")?;
        url.query_pairs_mut().extend_pairs([
            ("media", "music"),
            ("entity", "song"),
            ("limit", "25"),
            ("country", country),
            ("term", format!("{artist} {title} {album}").trim()),
        ]);
        let key = url.to_string();
        if let Some((old, time, item)) = &self.song_cache {
            if old == &key && time.elapsed() < Duration::from_secs(1800) {
                return Ok(item.clone());
            }
            if time.elapsed() < Duration::from_secs(3) {
                return Err("Recherche iTunes en cours.".into());
            }
        }
        let now = Instant::now();
        self.song_cache = Some((String::new(), now, None));
        let data: Value = serde_json::from_slice(&self.apple_json(&key, 512 * 1024)?)
            .map_err(|_| "Réponse iTunes invalide.")?;
        let value = listing(
            &data,
            &normalized(artist),
            &normalized(title),
            &normalized(album),
        );
        self.song_cache = Some((key, now, value.clone()));
        Ok(value)
    }
}
#[cfg(test)]
#[path = "radio_store_listing_tests.rs"]
mod tests;

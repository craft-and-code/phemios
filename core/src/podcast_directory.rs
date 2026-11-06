//! Explicit public Apple discovery reuses the RSS client's public-address and deadline guards.
use super::{FeedClient, apple::lookup_address, feed_address};
use serde_json::{Value, json};
use std::{
    collections::BTreeSet,
    time::{Duration, Instant},
};
use url::Url;
#[derive(Default)]
pub(super) struct Cache {
    entry: Option<(String, String, Instant, Value)>,
    attempted: Option<Instant>,
}
fn address(country: &str, term: &str) -> Result<(String, String, String), String> {
    let country = country.to_ascii_lowercase();
    let term = term.trim();
    if country.len() != 2
        || !country.bytes().all(|byte| byte.is_ascii_lowercase())
        || term.encode_utf16().count() > 120
        || term.chars().any(char::is_control)
    {
        return Err("Recherche de podcasts invalide.".into());
    }
    let address = if term.is_empty() {
        format!(
            "https://rss.marketingtools.apple.com/api/v2/{country}/podcasts/top/100/podcasts.json"
        )
    } else {
        let mut url = Url::parse("https://itunes.apple.com/search")
            .map_err(|_| "Catalogue podcasts indisponible.")?;
        url.query_pairs_mut().extend_pairs([
            ("media", "podcast"),
            ("entity", "podcast"),
            ("limit", "200"),
            ("country", country.as_str()),
            ("term", term),
        ]);
        url.to_string()
    };
    Ok((country, term.to_owned(), address))
}
fn bounded_text(value: &Value, empty: bool) -> Option<&str> {
    value.as_str().filter(|text| {
        text.encode_utf16().count() <= 512
            && (empty || !text.trim().is_empty())
            && !text.chars().any(char::is_control)
    })
}
fn show(row: &Value, chart: bool) -> Option<Value> {
    let (id, title, link) = if chart {
        if row["kind"] != "podcasts" {
            return None;
        }
        (
            row["id"].as_str()?.parse::<u64>().ok()?,
            &row["name"],
            &row["url"],
        )
    } else {
        if row["kind"] != "podcast" {
            return None;
        }
        (
            row["collectionId"].as_u64()?,
            &row["collectionName"],
            &row["collectionViewUrl"],
        )
    };
    let title = bounded_text(title, false)?;
    let url = link.as_str()?;
    if lookup_address(url).ok()?.0 != id {
        return None;
    }
    let author = bounded_text(&row["artistName"], true).unwrap_or("");
    let artwork = ["artworkUrl600", "artworkUrl100"]
        .into_iter()
        .filter_map(|key| row[key].as_str())
        .find(|url| url.starts_with("https://") && feed_address(url).is_ok());
    Some(json!({"id":id.to_string(),"title":title,"author":author,"url":url,"artwork":artwork}))
}
fn parse(bytes: &[u8], country: &str, term: &str) -> Result<Value, String> {
    let value: Value = serde_json::from_slice(bytes).map_err(|_| "Catalogue podcasts invalide.")?;
    let chart = term.is_empty();
    let rows = (if chart {
        &value["feed"]["results"]
    } else {
        &value["results"]
    })
    .as_array()
    .filter(|rows| rows.len() <= 200)
    .ok_or("Catalogue podcasts invalide.")?;
    let mut seen = BTreeSet::new();
    let mut items = Vec::new();
    let mut skipped = 0;
    for row in rows {
        if let Some(item) = show(row, chart)
            && items.len() < if chart { 100 } else { 200 }
            && seen.insert(item["id"].as_str().unwrap_or("").to_owned())
        {
            items.push(item);
        } else {
            skipped += 1;
        }
    }
    Ok(json!({"country":country,"term":term,"items":items,"skipped":skipped}))
}
impl FeedClient {
    /// Fetch only fixed directory endpoints after an explicit user action; never acquire RSS/audio.
    /// The last response is cached for thirty minutes; at most one acquisition per three seconds.
    pub fn directory(&mut self, country: &str, term: &str, refresh: bool) -> Result<Value, String> {
        let (country, term, address) = address(country, term)?;
        if !refresh
            && let Some((held_country, held_term, at, value)) = &self.directory.entry
            && held_country == &country
            && held_term == &term
            && at.elapsed() < Duration::from_secs(1800)
        {
            return Ok(value.clone());
        }
        if self
            .directory
            .attempted
            .is_some_and(|at| at.elapsed() < Duration::from_secs(3))
        {
            return Err(
                "Patientez quelques secondes avant une nouvelle recherche de podcasts.".into(),
            );
        }
        self.directory.attempted = Some(Instant::now());
        let bytes = self.apple_json(&address, 2 * 1024 * 1024)?;
        let value = parse(&bytes, &country, &term)?;
        self.directory.entry = Some((country, term, Instant::now(), value.clone()));
        Ok(value)
    }
}
#[cfg(test)]
#[path = "podcast_directory_tests.rs"]
mod tests;

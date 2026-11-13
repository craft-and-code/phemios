//! Public headlines use fixed Google News feeds and the existing bounded RSS transport.
use crate::podcast::{FeedClient, read_rss_body};
use std::time::{Duration, Instant};
use url::Url;

const FEED: &str = "https://news.google.com/rss";
const TIMEOUT: Duration = Duration::from_secs(15);
const MAX_BYTES: u64 = 512 * 1024;

fn language_tag(language: &str) -> bool {
    (2..=16).contains(&language.len())
        && language
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || byte == b'-')
}

fn feed_url(country: &str, language: &str, query: Option<&str>) -> Result<Url, String> {
    if country.len() != 2
        || !country.bytes().all(|byte| byte.is_ascii_uppercase())
        || !language_tag(language)
    {
        return Err("Édition d’actualité invalide.".into());
    }
    let mut address = Url::parse(FEED).map_err(|_| "Édition d’actualité invalide.")?;
    let locale = match (query, country, language) {
        (None, _, _) => language,
        (Some(_), "FR", "fr") => "fr",
        (Some(_), "US", "en") => "en-US",
        _ => return Err("Édition d’actualité invalide.".into()),
    };
    if let Some(query) = query {
        if query.trim().is_empty() || query.len() > 240 || query.chars().any(char::is_control) {
            return Err("Recherche d’actualité invalide.".into());
        }
        address.set_path("/rss/search");
        address.query_pairs_mut().append_pair("q", query);
    }
    address
        .query_pairs_mut()
        .append_pair("hl", locale)
        .append_pair("gl", country)
        .append_pair("ceid", &format!("{country}:{language}"));
    Ok(address)
}

// The short language can redirect to a canonical locale, e.g. en to en-GB.
fn edition_redirect(original: &Url, location: &str, country: &str) -> Result<Option<Url>, String> {
    let invalid = || "Redirection du fil d’actualité refusée.".to_owned();
    let url = original.join(location).map_err(|_| invalid())?;
    if url.origin() != original.origin()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.path() != original.path()
        || url.fragment().is_some()
    {
        return Err(invalid());
    }
    let (mut hl, mut gl, mut ceid) = (None, None, None);
    for (key, value) in url.query_pairs() {
        let field = match key.as_ref() {
            "hl" => &mut hl,
            "gl" => &mut gl,
            "ceid" => &mut ceid,
            _ => return Err(invalid()),
        };
        if field.replace(value).is_some() {
            return Err(invalid());
        }
    }
    let (Some(hl), Some(gl), Some(ceid)) = (hl, gl, ceid) else {
        return Err(invalid());
    };
    let (region, edition) = ceid.split_once(':').ok_or_else(invalid)?;
    if !language_tag(&hl) || !language_tag(edition) || gl != region {
        return Err(invalid());
    }
    Ok((region == country && url != *original).then_some(url))
}

/// Reads a public regional edition or searches for a place from a fixed French or US edition.
pub fn radio_headlines_feed(
    country: &str,
    language: &str,
    query: Option<&str>,
) -> Result<String, String> {
    let address = feed_url(country, language, query)?;
    let start = Instant::now();
    let client = FeedClient::default();
    let response = client.request_rss(address.as_str(), 0, TIMEOUT)?;
    if query.is_some() || response.status().is_success() {
        return read_rss_body(response, MAX_BYTES);
    }
    let location = response
        .headers()
        .get("location")
        .and_then(|value| value.to_str().ok())
        .filter(|_| response.status().is_redirection())
        .ok_or("Flux RSS indisponible ou adresse non publique.")?;
    let Some(canonical) = edition_redirect(&address, location, country)? else {
        return Ok(String::new());
    };
    drop(response);
    let remaining = TIMEOUT
        .checked_sub(start.elapsed())
        .filter(|duration| !duration.is_zero())
        .ok_or("Le fil d’actualité met trop de temps à répondre.")?;
    read_rss_body(
        client.request_rss(canonical.as_str(), 0, remaining)?,
        MAX_BYTES,
    )
}

#[cfg(test)]
#[path = "headlines_tests.rs"]
mod tests;

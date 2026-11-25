//! Provider identity, media-host and attribution admission for explicit artist PDF exports.
use super::INVALID;
use serde_json::Value;
pub(super) fn mbid(value: &str) -> bool {
    value.len() == 36
        && value.bytes().enumerate().all(|(i, c)| {
            if [8, 13, 18, 23].contains(&i) {
                c == b'-'
            } else {
                c.is_ascii_hexdigit()
            }
        })
}
pub(super) fn image_url(raw: &str) -> Option<String> {
    let mut url = url::Url::parse(raw).ok()?;
    if !matches!(url.scheme(), "http" | "https")
        || !url.username().is_empty()
        || url.password().is_some()
        || url.port().is_some()
        || url.fragment().is_some()
    {
        return None;
    }
    let admitted = match url.domain()? {
        "assets.fanart.tv" | "images.fanart.tv" => url.path().starts_with("/fanart/music/"),
        "upload.wikimedia.org" | "thumb.wikimedia.org" => {
            url.path().starts_with("/wikipedia/commons/")
                || url.path().starts_with("/wikipedia/fr/")
                || url.path().starts_with("/wikipedia/en/")
        }
        _ => false,
    };
    if url.query().is_some() {
        if !matches!(
            url.domain(),
            Some("upload.wikimedia.org" | "thumb.wikimedia.org")
        ) || !url.query_pairs().all(|(key, value)| {
            matches!(key.as_ref(), "utm_source" | "utm_campaign" | "utm_content")
                && value.len() <= 256
        }) {
            return None;
        }
        url.set_query(None);
    }
    if !admitted || url.path().len() > 4096 {
        return None;
    }
    url.set_scheme("https").ok()?;
    Some(url.to_string())
}
pub(super) fn plain(value: &str) -> String {
    scraper::Html::parse_fragment(value)
        .root_element()
        .text()
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .take(1000)
        .collect()
}
#[derive(Clone)]
pub(super) struct Candidate {
    pub(super) url: String,
    pub(super) source: String,
    pub(super) credit: String,
    pub(super) licence: String,
    pub(super) kind: &'static str,
}
pub(super) fn fanart(value: &Value, id: &str) -> Result<Vec<Candidate>, String> {
    if !mbid(id) || value["mbid"].as_str() != Some(id) {
        return Err(INVALID.into());
    }
    let mut rows = Vec::new();
    for (key, kind) in [
        ("artistbackground", "background"),
        ("artistthumb", "portrait"),
    ] {
        let Some(items) = value[key].as_array() else {
            continue;
        };
        let mut items: Vec<_> = items.iter().collect();
        items.sort_by_key(|row| {
            std::cmp::Reverse(
                row["likes"]
                    .as_str()
                    .and_then(|v| v.parse::<u64>().ok())
                    .unwrap_or(0),
            )
        });
        for row in items.into_iter().take(3) {
            if let Some(url) = row["url"].as_str().and_then(image_url) {
                rows.push(Candidate {
                    url,
                    source: format!("https://fanart.tv/artist/{id}/"),
                    credit: "FanArt.tv".into(),
                    licence: "Ayants droit d’origine / Original rights holders".into(),
                    kind,
                });
            }
        }
    }
    Ok(rows)
}

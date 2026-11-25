//! Attributed article photographs and the exact artist’s linked Commons gallery.
use super::sources::{Candidate, image_url, plain};
use super::{Client, INVALID};
use serde_json::Value;
/// Admit only attributed photographic files from Commons, preserving the lead image first.
pub(super) fn candidates(value: &Value, lead: Option<&str>) -> Result<Vec<Candidate>, String> {
    let pages = value["query"]["pages"].as_array().ok_or(INVALID)?;
    let mut pages: Vec<_> = pages.iter().collect();
    pages.sort_by_key(|page| usize::from(page["title"].as_str() != lead));
    let mut candidates = Vec::new();
    for page in pages {
        if !page["title"].as_str().is_some_and(|title| {
            [".jpg", ".jpeg", ".png"]
                .iter()
                .any(|suffix| title.to_lowercase().ends_with(suffix))
        }) {
            continue;
        }
        let Some(info) = page["imageinfo"].as_array().and_then(|rows| rows.first()) else {
            continue;
        };
        let width = info["width"].as_u64().unwrap_or(0);
        let height = info["height"].as_u64().unwrap_or(0);
        if width.min(height) < 700 || width.max(height) < 1200 {
            continue;
        }
        let Some(url) = info["thumburl"]
            .as_str()
            .or_else(|| info["url"].as_str())
            .and_then(image_url)
        else {
            continue;
        };
        let meta = &info["extmetadata"];
        let credit = plain(
            meta["Artist"]["value"]
                .as_str()
                .unwrap_or("Wikimedia Commons"),
        );
        let licence = plain(meta["LicenseShortName"]["value"].as_str().unwrap_or(""));
        if licence.is_empty() {
            continue;
        }
        let source = info["descriptionurl"]
            .as_str()
            .and_then(|value| {
                let url = url::Url::parse(value).ok()?;
                (url.scheme() == "https" && url.domain() == Some("commons.wikimedia.org"))
                    .then(|| url.to_string())
            })
            .ok_or(INVALID)?;
        candidates.push(Candidate {
            url,
            source,
            credit,
            licence,
            kind: if width < height {
                "portrait"
            } else {
                "background"
            },
        });
        if candidates.len() == 6 {
            break;
        }
    }
    Ok(candidates)
}
impl Client {
    pub(super) fn wiki(
        &self,
        language: &str,
        title: &str,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<(Vec<Candidate>, Vec<&'static str>), String> {
        if !matches!(language, "fr" | "en")
            || title.is_empty()
            || title.len() > 2048
            || title.chars().any(char::is_control)
        {
            return Err(INVALID.into());
        }
        current()?;
        let response = self.json(
            &format!("https://{language}.wikipedia.org/w/api.php"),
            &[
                ("action", "query"),
                ("format", "json"),
                ("formatversion", "2"),
                ("redirects", "1"),
                ("prop", "images|pageimages|pageprops"),
                ("ppprop", "wikibase_item"),
                ("piprop", "name"),
                ("titles", title),
                ("imlimit", "50"),
            ],
        )?;
        let page = response["query"]["pages"]
            .as_array()
            .and_then(|pages| pages.first());
        let lead = page
            .and_then(|page| page["pageimage"].as_str())
            .map(|name| format!("File:{name}"));
        let mut files: Vec<String> = page
            .and_then(|page| page["images"].as_array())
            .into_iter()
            .flatten()
            .filter_map(|file| file["title"].as_str())
            .filter_map(|name| {
                let name = name.split_once(':')?.1;
                (name.len() <= 2048
                    && !name.contains('|')
                    && !name.chars().any(char::is_control)
                    && [".jpg", ".jpeg", ".png"]
                        .iter()
                        .any(|suffix| name.to_lowercase().ends_with(suffix)))
                .then(|| format!("File:{name}"))
            })
            .collect();
        files.sort_by_key(|name| usize::from(Some(name.as_str()) != lead.as_deref()));
        files.truncate(24);
        let mut rows = Vec::new();
        let mut warnings = Vec::new();
        if !files.is_empty() {
            current()?;
            // Batch attribution/dimensions: one gallery request instead of one request per photograph.
            let response = self.json(
                "https://commons.wikimedia.org/w/api.php",
                &[
                    ("action", "query"),
                    ("format", "json"),
                    ("formatversion", "2"),
                    ("redirects", "1"),
                    ("prop", "imageinfo"),
                    ("titles", &files.join("|")),
                    ("iiprop", "url|size|extmetadata"),
                    ("iiurlwidth", "1920"),
                ],
            )?;
            rows = candidates(&response, lead.as_deref())?;
        }
        if rows.len() < 6
            && let Some(entity) = page.and_then(|page| page["pageprops"]["wikibase_item"].as_str())
        {
            match self.commons_gallery(entity, &current) {
                Ok(more) => rows.extend(more),
                Err(_) => {
                    warnings.push("La galerie Wikimedia Commons complémentaire est indisponible.")
                }
            }
        }
        current()?;
        Ok((rows, warnings))
    }
    fn commons_gallery(
        &self,
        entity: &str,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Vec<Candidate>, String> {
        if entity.len() < 2
            || entity.len() > 20
            || !entity.starts_with('Q')
            || !entity[1..].bytes().all(|byte| byte.is_ascii_digit())
        {
            return Err(INVALID.into());
        }
        current()?;
        let data = self.json(
            "https://www.wikidata.org/w/api.php",
            &[
                ("action", "wbgetentities"),
                ("format", "json"),
                ("ids", entity),
                ("props", "claims"),
            ],
        )?;
        let Some(category) = data["entities"][entity]["claims"]["P373"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|claim| claim["rank"] != "deprecated")
            .filter_map(|claim| claim["mainsnak"]["datavalue"]["value"].as_str())
            .find(|name| {
                !name.is_empty()
                    && name.len() <= 2048
                    && !name.contains('|')
                    && !name.chars().any(char::is_control)
            })
        else {
            return Ok(Vec::new());
        };
        current()?;
        let data = self.json(
            "https://commons.wikimedia.org/w/api.php",
            &[
                ("action", "query"),
                ("format", "json"),
                ("formatversion", "2"),
                ("generator", "categorymembers"),
                ("gcmtitle", &format!("Category:{category}")),
                ("gcmtype", "file"),
                ("gcmlimit", "24"),
                ("prop", "imageinfo"),
                ("iiprop", "url|size|extmetadata"),
                ("iiurlwidth", "1920"),
            ],
        )?;
        if data["query"]["pages"].is_null() {
            return Ok(Vec::new());
        }
        candidates(&data, None)
    }
}

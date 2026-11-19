//! An attributed JSON:API projection for one page, in the provider's collection order.
use super::{collection::CollectionSession, token_agent};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{HashMap, HashSet};
use url::Url;

const ORIGIN: &str = "https://openapi.tidal.com";
const PATH: &str = "/v2/userCollectionAlbums/me/relationships/items";
const INCLUDE: &str = "items.artists,items.coverArt";
const PLAYLISTS: &str = "/v2/userCollectionPlaylists/me/relationships/items";
const DISCOVERY: &str = "/v2/userDiscoveryMixes/me/relationships/items";
const SEARCH: &str = "/v2/searchResults";
const SEARCH_INCLUDE: &str = "albums.artists,albums.coverArt";

/// Read-only collections supported by the public TIDAL API.
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum CatalogueQuery {
    /// The user's saved albums.
    Albums,
    /// The user's saved playlists.
    Playlists,
    /// Tracks and videos from the user's discovery mix.
    Discovery,
    /// Catalog albums matching an explicitly submitted search.
    Search {
        /// Text entered in the main search field.
        query: String,
    },
}
const INVALID: &str = "Réponse du catalogue TIDAL invalide.";

#[derive(Serialize)]
struct Album {
    id: String,
    title: Option<String>,
    artists: Vec<String>,
    cover: Option<String>,
    url: Option<String>,
}

/// Read-only album page. Provider credentials and raw JSON never enter the WebView.
#[derive(Serialize)]
pub struct AlbumPage {
    albums: Vec<Album>,
    next: Option<String>,
}

impl CollectionSession {
    /// Return None on a rejected bearer so the native owner can refresh and retry once.
    pub fn albums(&self, cursor: Option<&str>) -> Result<Option<AlbumPage>, String> {
        self.catalogue(&CatalogueQuery::Albums, cursor)
    }

    /// Read a collection or catalog page without exposing the user's credentials to the UI.
    pub fn catalogue(
        &self,
        request: &CatalogueQuery,
        cursor: Option<&str>,
    ) -> Result<Option<AlbumPage>, String> {
        let agent = token_agent();
        match request {
            CatalogueQuery::Albums => {
                let url = page_url(PATH, INCLUDE, cursor)?;
                self.read_page(&agent, &url, cursor)
            }
            CatalogueQuery::Playlists => {
                let mut url = page_url(PLAYLISTS, "items.coverArt", cursor)?;
                url.query_pairs_mut().append_pair("collectionView", "FLAT");
                self.read_page(&agent, &url, cursor)
            }
            CatalogueQuery::Discovery => {
                if !self.has_catalogue() {
                    return Err("Reconnectez TIDAL pour autoriser les recommandations.".into());
                }
                let url = page_url(
                    DISCOVERY,
                    "items.artists,items.albums.coverArt,items.thumbnailArt",
                    cursor,
                )?;
                self.read_page(&agent, &url, cursor)
            }
            CatalogueQuery::Search { query } => self.search(&agent, query, cursor),
        }
    }

    fn search(
        &self,
        agent: &ureq::Agent,
        query: &str,
        cursor: Option<&str>,
    ) -> Result<Option<AlbumPage>, String> {
        if !self.has_catalogue() {
            return Err("Reconnectez TIDAL pour autoriser la recherche dans son catalogue.".into());
        }
        let query = query.trim();
        if query.is_empty() || query.chars().count() > 256 || query.chars().any(char::is_control) {
            return Err("Recherche TIDAL invalide.".into());
        }
        // Cursors belong to the exact opaque search ID issued for the first page.
        let (id, cursor) = match cursor {
            Some(cursor) if cursor.len() <= 12 * 1024 => {
                let (id, inner): (String, String) =
                    serde_json::from_str(cursor).map_err(|_| INVALID)?;
                (id, Some(inner))
            }
            Some(_) => return Err(INVALID.into()),
            None => {
                let mut lookup = Url::parse(&format!("{ORIGIN}{SEARCH}")).map_err(|_| INVALID)?;
                lookup.query_pairs_mut().append_pair("filter[query]", query);
                let Some(document) = self.read_json(agent, lookup.as_str())? else {
                    return Ok(None);
                };
                let result = &document["data"][0];
                let id = clean(&result["id"])
                    .filter(|_| result["type"] == "searchResults")
                    .ok_or(INVALID)?;
                (id.to_owned(), None)
            }
        };
        let url = page_url(&search_albums_path(&id)?, SEARCH_INCLUDE, cursor.as_deref())?;
        let Some(mut page) = self.read_page(agent, &url, cursor.as_deref())? else {
            return Ok(None);
        };
        page.next = page
            .next
            .map(|next| serde_json::to_string(&(&id, next)).map_err(|_| INVALID))
            .transpose()?;
        Ok(Some(page))
    }

    fn read_page(
        &self,
        agent: &ureq::Agent,
        url: &Url,
        cursor: Option<&str>,
    ) -> Result<Option<AlbumPage>, String> {
        self.read_json(agent, url.as_str())?
            .map(|value| project(&value, url, cursor))
            .transpose()
    }

    fn read_json(&self, agent: &ureq::Agent, url: &str) -> Result<Option<Value>, String> {
        let mut response = agent
            .get(url)
            .header("Accept", "application/vnd.api+json")
            .header("Authorization", &format!("Bearer {}", self.access_token()))
            .call()
            .map_err(|_| "Impossible de joindre le catalogue TIDAL.")?;
        match response.status().as_u16() {
            200 => {}
            401 => return Ok(None),
            403 => return Err(
                "TIDAL refuse cet accès. Vérifiez les permissions de Phémios et reconnectez TIDAL."
                    .into(),
            ),
            404 => return Err("Ce contenu TIDAL est indisponible pour votre compte.".into()),
            429 => return Err("Limite TIDAL atteinte. Réessayez dans quelques instants.".into()),
            _ => return Err("Le catalogue TIDAL est momentanément indisponible.".into()),
        }
        let body = response
            .body_mut()
            .with_config()
            .limit(4 * 1024 * 1024)
            .read_to_vec()
            .map_err(|_| INVALID)?;
        serde_json::from_slice(&body)
            .map(Some)
            .map_err(|_| INVALID.into())
    }
}

fn valid_cursor(value: &str) -> bool {
    !value.is_empty() && value.len() <= 4096 && !value.chars().any(char::is_control)
}

fn search_albums_path(id: &str) -> Result<String, String> {
    if id.is_empty()
        || id.len() > 1024
        || id == "."
        || id == ".."
        || id.chars().any(char::is_control)
    {
        return Err(INVALID.into());
    }
    let mut url = Url::parse(&format!("{ORIGIN}{SEARCH}")).map_err(|_| INVALID)?;
    url.path_segments_mut()
        .map_err(|_| INVALID)?
        .extend([id, "relationships", "albums"]);
    Ok(url.path().to_owned())
}

fn page_url(path: &str, include: &str, cursor: Option<&str>) -> Result<Url, String> {
    let mut url = Url::parse(&format!("{ORIGIN}{path}")).map_err(|_| INVALID)?;
    url.query_pairs_mut().append_pair("include", include);
    if let Some(cursor) = cursor {
        if !valid_cursor(cursor) {
            return Err(INVALID.into());
        }
        url.query_pairs_mut().append_pair("page[cursor]", cursor);
    }
    Ok(url)
}

fn next_cursor(next: &Value, base: &Url, current: Option<&str>) -> Result<Option<String>, String> {
    if next.is_null() {
        return Ok(None);
    }
    let link = next
        .as_str()
        .or_else(|| next["href"].as_str())
        .ok_or(INVALID)?;
    if link.len() > 8192 {
        return Err(INVALID.into());
    }
    let url = base.join(link).map_err(|_| INVALID)?;
    let segments = |path: &str| {
        path.strip_prefix("/v2/")
            .unwrap_or(path.trim_start_matches('/'))
            .split('/')
            .map(str::to_owned)
            .collect::<Vec<_>>()
    };
    let actual = segments(url.path());
    let expected = segments(base.path());
    // Collection links may replace the "me" alias with the concrete account ID.
    let same_relationship = actual.len() == 4
        && expected.len() == 4
        && actual[0] == expected[0]
        && !actual[1].is_empty()
        && actual[2..] == expected[2..]
        && (actual[1] == expected[1] || expected[1] == "me");
    if url.origin() != base.origin()
        || !url.username().is_empty()
        || url.password().is_some()
        || url.fragment().is_some()
        || !same_relationship
    {
        return Err(INVALID.into());
    }
    let mut params = url.query_pairs().filter(|(key, _)| key == "page[cursor]");
    let (_, cursor) = params.next().ok_or(INVALID)?;
    if !valid_cursor(&cursor) || params.next().is_some() || current == Some(cursor.as_ref()) {
        return Err(INVALID.into());
    }
    Ok(Some(cursor.into_owned()))
}

type Includes<'a> = HashMap<(&'a str, &'a str), &'a Value>;

fn includes(value: &Value) -> Includes<'_> {
    value["included"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| Some(((row["type"].as_str()?, row["id"].as_str()?), row)))
        .collect()
}

fn related<'a>(
    album: &'a Value,
    name: &str,
    included: &'a Includes<'a>,
) -> impl Iterator<Item = &'a Value> {
    album["relationships"][name]["data"]
        .as_array()
        .into_iter()
        .flatten()
        .filter_map(|row| {
            included
                .get(&(row["type"].as_str()?, row["id"].as_str()?))
                .copied()
        })
}

fn clean(value: &Value) -> Option<&str> {
    value.as_str().map(str::trim).filter(|text| {
        !text.is_empty() && text.len() <= 1024 && !text.chars().any(char::is_control)
    })
}

fn safe_url(href: &str, hosts: &[&str]) -> Option<Url> {
    if href.len() > 2048 || href.chars().any(|c| c.is_control() || c.is_whitespace()) {
        return None;
    }
    let url = Url::parse(href).ok()?;
    (url.scheme() == "https"
        && url.host_str().is_some_and(|h| hosts.contains(&h))
        && url.port().is_none()
        && url.username().is_empty()
        && url.password().is_none())
    .then_some(url)
}

fn cover(item: &Value, relationship: &str, included: &Includes<'_>) -> Option<String> {
    related(item, relationship, included)
        .filter(|row| row["type"] == "artworks" && row["attributes"]["mediaType"] == "IMAGE")
        .flat_map(|row| row["attributes"]["files"].as_array().into_iter().flatten())
        .filter_map(|file| {
            Some((
                file["meta"]["width"].as_u64().unwrap_or(0),
                safe_url(
                    file["href"].as_str()?,
                    &["resources.tidal.com", "images.tidal.com"],
                )?,
            ))
        })
        .min_by_key(|(width, _)| (u64::abs_diff(*width, 320), *width))
        .map(|(_, url)| url.to_string())
}

fn item_url(item: &Value, kind: &str) -> Option<String> {
    item["attributes"]["externalLinks"]
        .as_array()
        .into_iter()
        .flatten()
        .find_map(|link| {
            let url = safe_url(
                link["href"].as_str()?,
                &["tidal.com", "www.tidal.com", "listen.tidal.com"],
            )?;
            let path = url.path().trim_start_matches('/');
            (path.starts_with(&format!("{kind}/")) || path.starts_with(&format!("browse/{kind}/")))
                .then(|| url.to_string())
        })
}

fn project(value: &Value, base: &Url, cursor: Option<&str>) -> Result<AlbumPage, String> {
    let rows = value["data"].as_array().ok_or(INVALID)?;
    let included = includes(value);
    let mut seen = HashSet::new();
    let mut albums = Vec::with_capacity(rows.len());
    for row in rows {
        let id = clean(&row["id"]).ok_or(INVALID)?;
        let resource = clean(&row["type"]).ok_or(INVALID)?;
        let (kind, title_field) = match (base.path(), resource) {
            (PLAYLISTS, "playlists") => ("playlist", "name"),
            (DISCOVERY, "tracks") => ("track", "title"),
            (DISCOVERY, "videos") => ("video", "title"),
            (path, "albums") if path == PATH || path.starts_with(SEARCH) => ("album", "title"),
            _ => return Err(INVALID.into()),
        };
        if !seen.insert((resource, id)) {
            continue;
        }
        let item = included.get(&(resource, id)).copied().unwrap_or(row);
        let artists = related(item, "artists", &included)
            .filter(|artist| artist["type"] == "artists")
            .filter_map(|artist| clean(&artist["attributes"]["name"]).map(str::to_owned))
            .collect();
        albums.push(Album {
            id: if base.path() == DISCOVERY {
                format!("{kind}:{id}")
            } else {
                id.into()
            },
            title: clean(&item["attributes"][title_field]).map(str::to_owned),
            artists,
            cover: match kind {
                "track" => related(item, "albums", &included)
                    .find_map(|album| cover(album, "coverArt", &included)),
                "video" => cover(item, "thumbnailArt", &included),
                _ => cover(item, "coverArt", &included),
            },
            url: item_url(item, kind),
        });
    }
    Ok(AlbumPage {
        albums,
        next: next_cursor(&value["links"]["next"], base, cursor)?,
    })
}

#[cfg(test)]
#[path = "albums_tests.rs"]
mod tests;

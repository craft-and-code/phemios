//! Complete same-epoch presentation, bounded before retaining another page.
use super::Client;
use serde_json::{Value, json};
use std::io::{self, Write};

// Count serialized bytes without constructing a second page-sized JSON buffer.
struct SnapshotBudget {
    remaining: u64,
}
impl Write for SnapshotBudget {
    fn write(&mut self, bytes: &[u8]) -> io::Result<usize> {
        self.remaining = self
            .remaining
            .checked_sub(bytes.len() as u64)
            .ok_or_else(|| io::Error::other("catalogue limit exceeded"))?;
        Ok(bytes.len())
    }
    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}
impl SnapshotBudget {
    fn reserve(&mut self, value: &Value) -> Result<(), String> {
        serde_json::to_writer(self, value).map_err(|_| "Catalogue trop grand pour ce cache.".into())
    }
}
// Older servers supply only the scan date. SQLite supplies a revision on
// every projection so two publications in the same second cannot be mixed.
#[derive(PartialEq, Eq)]
struct CatalogStamp {
    scanned_at: u64,
    revision: Option<String>,
}
impl CatalogStamp {
    fn read(page: &Value) -> Result<Self, String> {
        let revision = match page.get("catalog_revision") {
            None => None,
            Some(Value::String(value))
                if !value.is_empty()
                    && value.len() <= 20
                    && value.bytes().all(|byte| byte.is_ascii_digit()) =>
            {
                Some(value.clone())
            }
            _ => return Err("Pagination Aède invalide.".into()),
        };
        Ok(Self {
            scanned_at: page["scanned_at"]
                .as_u64()
                .ok_or("Pagination Aède invalide.")?,
            revision,
        })
    }
}

/// Admission holds no network lock and also discards a reply retired during its request.
fn admitted<T>(
    current: &impl Fn() -> Result<(), String>,
    work: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    current()?;
    let result = work();
    current()?;
    result
}
impl Client {
    /// Synchronize complete same-epoch public projections under the cache's shared JSON-byte limit.
    /// Oversized pages fail before retention; differing projection epochs allow three attempts.
    pub fn snapshot(&self) -> Result<Value, String> {
        self.snapshot_admitted(|| Ok(()))
    }
    /// Check the caller's exact session before/after each policy, page and detail request.
    /// Retiring admission prevents follow-up IO; an already dispatched request may finish.
    pub fn snapshot_admitted(
        &self,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Value, String> {
        for _ in 0..3 {
            let policy = admitted(&current, || self.parental_status_admitted(&current))?;
            let mut budget = SnapshotBudget {
                remaining: crate::cache::MAX_LEGACY_CATALOG,
            };
            // Reserve the fixed wrapper first; page-array overhead is deliberately conservative.
            budget.reserve(&json!({"artists":[],"albums":[],"tracks":[],"labels":[],"scannedAt":u64::MAX,"server":self.server,"accountId":self.account["id"]}))?;
            if let Some(status) = policy
                .as_ref()
                .filter(|status| status["policy"]["enabled"] == true)
            {
                budget.reserve(&json!({"parentalEnabled": true, "parentalRevision":status["revision"], "parentalPolicy":status["policy"]}))?;
            }
            let supervised = policy
                .as_ref()
                .is_some_and(|v| v["policy"]["enabled"] == true);
            let artists = self.pages(
                "/api/v1/presentation/artists",
                &mut budget,
                &current,
                !supervised,
            )?;
            if let Some(demand) = artists.3 {
                if admitted(&current, || self.parental_status_admitted(&current))?
                    .as_ref()
                    .map(|v| (&v["revision"], &v["policy"]))
                    != policy.as_ref().map(|v| (&v["revision"], &v["policy"]))
                {
                    continue;
                }
                return Ok(json!({
                    "artists": [], "albums": [], "tracksOnDemand": true, "catalogueOnDemand": demand,
                    "scannedAt": artists.1.scanned_at, "server": self.server, "accountId": self.account["id"],
                }));
            }
            let indexed = artists.1.revision.is_some() && !supervised;
            if indexed {
                budget.remaining +=
                    crate::cache::MAX_INDEXED_CATALOG - crate::cache::MAX_LEGACY_CATALOG;
            }
            let albums = self.pages("/api/v1/presentation/albums", &mut budget, &current, false)?;
            let mut tracks = self.pages(
                "/api/v1/presentation/tracks",
                &mut budget,
                &current,
                !supervised,
            )?;
            if indexed && !tracks.2 {
                return Err("Pagination Aède incohérente.".into());
            }
            for track in &mut tracks.0 {
                let fields = track.as_object_mut().ok_or("Piste Aède invalide.")?;
                fields.retain(|key, _| {
                    matches!(
                        key.as_str(),
                        "reference"
                            | "title"
                            | "release"
                            | "album_title"
                            | "disc_no"
                            | "track_no"
                            | "album_position"
                            | "duration_ms"
                            | "analysis_available"
                            | "lyrics_available"
                            | "spectrum_available"
                    )
                });
            }
            let summaries = self.pages("/api/v1/labels", &mut budget, &current, false)?;
            if artists.1 == albums.1 && artists.1 == tracks.1 && artists.1 == summaries.1 {
                let labels = self.label_details(summaries.0, &mut budget, &current)?;
                if !labels.is_empty() {
                    // Detail responses have no epoch: a final label probe refuses torn associations.
                    let probe = admitted(&current, || {
                        self.request_admitted(
                            "GET",
                            "/api/v1/labels",
                            &[("offset", "0"), ("limit", "1")],
                            None,
                            &current,
                        )
                    })?;
                    if CatalogStamp::read(&probe)? != artists.1
                        || probe["total"].as_u64() != Some(labels.len() as u64)
                    {
                        continue;
                    }
                }
                if admitted(&current, || self.parental_status_admitted(&current))?
                    .as_ref()
                    .map(|v| (&v["revision"], &v["policy"]))
                    != policy.as_ref().map(|v| (&v["revision"], &v["policy"]))
                {
                    continue;
                }
                let mut snapshot = json!({"artists":artists.0,"albums":albums.0,"tracks":tracks.0,"labels":labels,"scannedAt":artists.1.scanned_at,"server":self.server,"accountId":self.account["id"]});
                if tracks.2 {
                    let fields = snapshot.as_object_mut().ok_or("Catalogue Aède invalide.")?;
                    fields.remove("tracks");
                    fields.insert("tracksOnDemand".into(), Value::Bool(true));
                }
                if let Some(policy) = policy.filter(|policy| policy["policy"]["enabled"] == true) {
                    snapshot["parentalEnabled"] = Value::Bool(true);
                    snapshot["parentalRevision"] = policy["revision"].clone();
                    snapshot["parentalPolicy"] = policy["policy"].clone();
                }
                return Ok(snapshot);
            }
        }
        Err("Le catalogue change pendant la synchronisation. Réessayez.".into())
    }
    fn label_details(
        &self,
        summaries: Vec<Value>,
        budget: &mut SnapshotBudget,
        current: &impl Fn() -> Result<(), String>,
    ) -> Result<Vec<Value>, String> {
        let mut labels = Vec::with_capacity(summaries.len());
        for summary in summaries {
            let reference = summary["reference"]
                .as_str()
                .ok_or("Label Aède invalide.")?;
            let detail = admitted(current, || {
                self.request_admitted("GET", "/api/v1/label", &[("ref", reference)], None, current)
            })?;
            if detail["reference"] != summary["reference"]
                || detail["name"] != summary["name"]
                || !detail["releases"].is_array()
                || summary["release_count"].as_u64()
                    != detail["releases"].as_array().map(|rows| rows.len() as u64)
            {
                return Err("Label Aède invalide.".into());
            }
            // Copy only this public contract, never arbitrary response extensions or owner data.
            let mut label = json!({"reference":detail["reference"], "name":detail["name"],
                "release_count":summary["release_count"], "releases":detail["releases"]});
            if let Some(logo) = detail.get("logo") {
                if !logo.is_boolean() {
                    return Err("Disponibilité du logo de label invalide.".into());
                }
                label["logo"] = logo.clone();
            }
            if !detail["biography"].is_null() {
                let prose = &detail["biography"];
                if ["text", "url", "lang", "licence", "source"]
                    .iter()
                    .any(|key| prose[key].as_str().is_none())
                {
                    return Err("Biographie Aède invalide.".into());
                }
                label["biography"] = json!({"text":prose["text"], "url":prose["url"], "lang":prose["lang"], "licence":prose["licence"], "source":prose["source"]});
            }
            budget.reserve(&label)?;
            labels.push(label);
        }
        Ok(labels)
    }
    fn pages(
        &self,
        path: &str,
        budget: &mut SnapshotBudget,
        current: &impl Fn() -> Result<(), String>,
        allow_deferred: bool,
    ) -> Result<(Vec<Value>, CatalogStamp, bool, Option<Value>), String> {
        let mut items = Vec::new();
        let mut stamp = None;
        let mut total = None;
        loop {
            let offset = items.len().to_string();
            let limit =
                if path == "/api/v1/presentation/artists" && items.is_empty() && allow_deferred {
                    1
                } else {
                    200
                };
            let limit_arg = limit.to_string();
            let mut page = admitted(current, || {
                self.request_admitted(
                    "GET",
                    path,
                    &[("offset", &offset), ("limit", &limit_arg)],
                    None,
                    current,
                )
            })?;
            let count = page["total"]
                .as_u64()
                .and_then(|count| usize::try_from(count).ok())
                .filter(|count| *count <= 1_000_000)
                .ok_or("Pagination Aède invalide.")?;
            let at = CatalogStamp::read(&page)?;
            if stamp.as_ref().is_some_and(|previous| previous != &at)
                || total.is_some_and(|previous| previous != count)
            {
                return Err("Le catalogue a changé. Relancez la synchronisation.".into());
            }
            total = Some(count);
            let rows = page["items"]
                .as_array()
                .ok_or("Pagination Aède invalide.")?;
            if rows.len() > limit
                || page["offset"].as_u64() != Some(items.len() as u64)
                || items.len() + rows.len() > count
                || rows.is_empty() && items.len() < count
            {
                return Err("Pagination Aède incohérente.".into());
            }
            if allow_deferred
                && items.is_empty()
                && path == "/api/v1/presentation/artists"
                && let Some(demand) = page.get("catalogue_on_demand")
            {
                if !crate::cache::valid_demand(demand)
                    || demand["artists"] != count as u64
                    || at.revision.as_deref() != demand["revision"].as_str()
                    || rows.len() != count.min(limit)
                {
                    return Err("Pagination Aède incohérente.".into());
                }
                return Ok((Vec::new(), at, false, Some(demand.clone())));
            }
            if allow_deferred
                && items.is_empty()
                && path == "/api/v1/presentation/tracks"
                && page["tracks_on_demand"] == true
                && rows.len() == count.min(200)
            {
                return Ok((Vec::new(), at, true, None));
            }
            budget.reserve(&page["items"])?;
            items.append(
                page.get_mut("items")
                    .and_then(Value::as_array_mut)
                    .ok_or("Pagination Aède invalide.")?,
            );
            if items.len() == count {
                return Ok((items, at, false, None));
            }
            stamp = Some(at);
        }
    }
}

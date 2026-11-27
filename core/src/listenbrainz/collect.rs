use super::model::{Document, MAX_PENDING, Observed, Submission, key, text};
use crate::network::Client;
use serde_json::{Value, json};

pub(super) fn history(
    client: &Client,
    current: &impl Fn() -> Result<(), String>,
) -> Result<Value, String> {
    let value = client.request_admitted(
        "GET",
        "/api/me/v1/history",
        &[("limit", "200")],
        None,
        current,
    )?;
    if value["items"]
        .as_array()
        .is_none_or(|rows| rows.len() > 200)
        || value["tracks"]
            .as_array()
            .is_none_or(|rows| rows.len() > 200)
    {
        return Err("Historique Aède invalide pour ListenBrainz.".into());
    }
    Ok(value)
}
// Retained outgoing metadata must not outlive a newly activated catalogue filter.
pub(super) fn sharing_allowed(
    client: &Client,
    current: &impl Fn() -> Result<(), String>,
) -> Result<bool, String> {
    let Some(status) = client.external_parental_status_admitted(current)? else {
        return Ok(true);
    };
    if status["policy"]["enabled"] != true {
        return Ok(true);
    };
    let policy = &status["policy"];
    let mut filtered = false;
    for key in ["blocked_artists", "blocked_albums", "blocked_tracks"] {
        match policy.get(key) {
            Some(value) => {
                filtered |= !value
                    .as_array()
                    .ok_or("État du contrôle parental invalide.")?
                    .is_empty()
            }
            None if key == "blocked_artists" => {
                return Err("État du contrôle parental invalide.".into());
            }
            None => {}
        }
    }
    Ok(!filtered)
}

pub(super) fn mbid(reference: &str, kind: &str) -> Option<String> {
    let id = reference.strip_prefix(kind)?;
    let id = id.strip_prefix("mbid:").unwrap_or(id);
    (id.len() == 36
        && id.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        }))
    .then(|| id.to_ascii_lowercase())
}
pub(super) fn collect(
    document: &mut Document,
    history: &Value,
    client: &Client,
    now: u64,
    current: &impl Fn() -> Result<(), String>,
) -> Result<bool, String> {
    let rows = history["items"]
        .as_array()
        .ok_or("Historique Aède invalide.")?;
    let tracks = history["tracks"]
        .as_array()
        .ok_or("Historique Aède invalide.")?;
    let mut changed = false;
    let scan = history["scanned_at"].as_u64();
    let mut lookups = 0;
    for row in rows.iter().rev() {
        let Some(at) = row["at"].as_u64().filter(|at| {
            *at > document.since && *at >= 1033430400 && *at <= now.saturating_add(60)
        }) else {
            continue;
        };
        let Some(id) = key(row) else { continue };
        if document.seen.contains(&id) || document.pending.iter().any(|p| p.key == id) {
            continue;
        }
        let played = row["ms_played"]
            .as_u64()
            .ok_or("Durée d’écoute Aède invalide.")?;
        if played == 0 {
            continue;
        }
        if document
            .observed
            .iter()
            .any(|old| old.key == id && old.ms == played && old.scan == scan)
        {
            continue;
        }

        let Some(track) = tracks.iter().find(|t| t["track"] == row["track"]) else {
            continue;
        };
        let (Some(title), Some(artist)) = (text(&track["title"]), text(&track["artist"])) else {
            continue;
        };
        let reference = row["track"]
            .as_str()
            .ok_or("Référence d’écoute Aède invalide.")?;
        if lookups >= 16 {
            break;
        }
        lookups += 1;
        let detail = client.request_admitted(
            "GET",
            "/api/v1/track",
            &[("ref", reference)],
            None,
            current,
        )?;
        let duration = detail["duration_ms"].as_u64().filter(|ms| *ms > 0);
        let threshold = duration
            .map(|ms| ms.div_ceil(2).min(240_000))
            .unwrap_or(240_000);
        if played < threshold {
            document.observed.retain(|row| row.key != id);
            document.observed.push(Observed {
                key: id,
                ms: played,
                scan,
            });
            if document.observed.len() > 256 {
                document.observed.remove(0);
            }
            changed = true;
            continue;
        }
        if document.pending.len() >= MAX_PENDING {
            changed = true;
            document.error = Some(
                "La file ListenBrainz est pleine. Les écoutes déjà collectées sont conservées."
                    .into(),
            );
            break;
        }
        let mut metadata = json!({"artist_name":artist,"track_name":title,"additional_info":{"submission_client":"Phémios","submission_client_version":env!("CARGO_PKG_VERSION")}});
        if let Some(album) = text(&track["album"]) {
            metadata["release_name"] = album.into();
        }
        if let Some(ms) = duration.filter(|ms| *ms <= 2073600000) {
            metadata["additional_info"]["duration_ms"] = ms.into();
        }
        if let Some(id) = detail["recording"]
            .as_str()
            .and_then(|r| mbid(r, "recording:"))
        {
            metadata["additional_info"]["recording_mbid"] = id.into();
        }
        let artists: Vec<_> = track["artists"]
            .as_array()
            .into_iter()
            .flatten()
            .filter_map(|a| a["reference"].as_str().and_then(|r| mbid(r, "artist:")))
            .take(64)
            .collect();
        if !artists.is_empty() {
            metadata["additional_info"]["artist_mbids"] = json!(artists);
        }
        changed = true;
        document.pending.push(Submission {
            key: id,
            payload: json!({"listened_at":at,"track_metadata":metadata}),
        });
    }
    Ok(changed)
}

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

pub(super) const MAX_PENDING: usize = 512;
pub(super) const MAX_SEEN: usize = 1024;

/// Explicit changes from the account-scoped settings; credentials never appear in responses.
#[derive(Deserialize)]
#[serde(tag = "action", rename_all = "snake_case", deny_unknown_fields)]
pub enum Change {
    /// Read public configuration metadata without network IO.
    Read,
    /// Validate and retain a new personal token, initially disabled.
    SaveToken {
        /// Personal ListenBrainz token.
        token: String,
    },
    /// Explicitly enable or pause future submissions.
    SetEnabled {
        /// Whether submission is permitted.
        enabled: bool,
    },
    /// Forget this credential and its derived outgoing queue, preserving Aède history.
    Remove,
    /// Collect confirmed native history and attempt one bounded delivery batch.
    Sync,
}

/// Native-only state passed to the host's exact-session private-write boundary.
#[derive(Default, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Document {
    pub(super) token: Option<String>,
    pub(super) username: Option<String>,
    pub(super) enabled: bool,
    pub(super) since: u64,
    pub(super) pending: Vec<Submission>,
    pub(super) seen: Vec<String>,
    pub(super) observed: Vec<Observed>,
    pub(super) sent: u64,
    pub(super) last_sent_at: Option<u64>,
    pub(super) retry_at: u64,
    pub(super) error: Option<String>,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Submission {
    pub(super) key: String,
    pub(super) payload: Value,
}
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub(super) struct Observed {
    pub(super) key: String,
    pub(super) ms: u64,
    pub(super) scan: Option<u64>,
}
fn fields(value: &Value, allowed: &[&str]) -> bool {
    value
        .as_object()
        .is_some_and(|object| object.keys().all(|key| allowed.contains(&key.as_str())))
}
fn valid_payload(value: &Value) -> bool {
    let metadata = &value["track_metadata"];
    let info = &metadata["additional_info"];
    fields(value, &["listened_at", "track_metadata"])
        && value["listened_at"]
            .as_u64()
            .is_some_and(|n| (1033430400..=9007199254740991).contains(&n))
        && fields(
            metadata,
            &[
                "artist_name",
                "track_name",
                "release_name",
                "additional_info",
            ],
        )
        && text(&metadata["artist_name"]).is_some()
        && text(&metadata["track_name"]).is_some()
        && metadata
            .get("release_name")
            .is_none_or(|v| text(v).is_some())
        && fields(
            info,
            &[
                "submission_client",
                "submission_client_version",
                "duration_ms",
                "recording_mbid",
                "artist_mbids",
            ],
        )
        && text(&info["submission_client"]).is_some()
        && text(&info["submission_client_version"]).is_some()
        && info
            .get("duration_ms")
            .is_none_or(|v| v.as_u64().is_some_and(|n| n > 0 && n <= 2073600000))
        && info.get("recording_mbid").is_none_or(|v| {
            v.as_str()
                .and_then(|s| super::collect::mbid(s, ""))
                .is_some()
        })
        && info.get("artist_mbids").is_none_or(|v| {
            v.as_array().is_some_and(|a| {
                a.len() <= 64
                    && a.iter().all(|v| {
                        v.as_str()
                            .and_then(|s| super::collect::mbid(s, ""))
                            .is_some()
                    })
            })
        })
        && value.to_string().len() <= 8192
}
pub(super) fn valid_token(token: &str) -> bool {
    (16..=128).contains(&token.len())
        && token
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || b"-_".contains(&c))
}
pub(super) fn text(value: &Value) -> Option<&str> {
    value
        .as_str()
        .filter(|s| !s.trim().is_empty() && s.len() <= 1024 && !s.chars().any(char::is_control))
}
pub(super) fn key(row: &Value) -> Option<String> {
    let at = row["at"].as_u64()?;
    let track = row["track"]
        .as_str()
        .filter(|s| s.starts_with("track:") && s.len() <= 16384)?;
    let hash = ring::digest::digest(&ring::digest::SHA256, format!("{at}\n{track}").as_bytes());
    Some(hash.as_ref().iter().map(|b| format!("{b:02x}")).collect())
}
impl Document {
    pub(super) fn status(&self) -> Value {
        json!({"configured":self.token.is_some(),"username":self.username,"enabled":self.enabled,
            "pending":self.pending.len(),"sent":self.sent,"last_sent_at":self.last_sent_at,"retry_at":self.retry_at,"error":self.error})
    }
    pub(super) fn validate(&self) -> Result<(), String> {
        if self
            .token
            .as_deref()
            .is_some_and(|token| !valid_token(token))
            || self.token.is_some() != self.username.is_some()
            || self
                .username
                .as_ref()
                .is_some_and(|s| text(&Value::String(s.clone())).is_none())
            || (self.enabled && (self.token.is_none() || self.since == 0))
            || self.pending.len() > MAX_PENDING
            || self.seen.len() > MAX_SEEN
            || self.observed.len() > 256
            || self.error.as_ref().is_some_and(|s| s.len() > 2048)
            || self.sent > 9007199254740991
            || self.since > 9007199254740991
            || self.retry_at > 9007199254740991
            || self.last_sent_at.is_some_and(|n| n > 9007199254740991)
            || (self.token.is_none() && !self.pending.is_empty())
            || self.observed.iter().any(|row| {
                row.key.len() != 64
                    || !row.key.bytes().all(|b| b.is_ascii_hexdigit())
                    || row.ms > 9007199254740991
            })
            || self
                .seen
                .iter()
                .chain(self.pending.iter().map(|row| &row.key))
                .any(|s| s.len() != 64 || !s.bytes().all(|b| b.is_ascii_hexdigit()))
            || self.pending.iter().any(|row| !valid_payload(&row.payload))
        {
            return Err(
                "Configuration ListenBrainz illisible ; les données sont conservées.".into(),
            );
        }
        Ok(())
    }
    pub(super) fn remember(&mut self, id: String) {
        if !self.seen.contains(&id) {
            self.seen.push(id);
        }
        if self.seen.len() > MAX_SEEN {
            self.seen.drain(..self.seen.len() - MAX_SEEN);
        }
    }
}

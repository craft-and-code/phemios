//! One allowlist for live records and retained-file export; arbitrary text is never copied.
use serde_json::{Value, json};
use std::time::Duration;
fn label<'a>(value: &str, allowed: &'a [&'a str]) -> &'a str {
    allowed
        .iter()
        .copied()
        .find(|known| *known == value)
        .unwrap_or("other")
}
fn text<'a>(value: &'a Value, key: &str) -> &'a str {
    value[key].as_str().unwrap_or("")
}
fn version(value: &str) -> String {
    if !value.is_empty()
        && value.len() <= 32
        && value
            .bytes()
            .all(|byte| byte.is_ascii_digit() || byte == b'.')
    {
        value.into()
    } else {
        "unknown".into()
    }
}
pub(super) fn header(app: &str, embedded: &Value) -> Value {
    let revision = text(embedded, "audio_revision");
    json!({"category":"build","app":version(app),"aede":version(text(embedded,"aede")),"analysis":version(text(embedded,"flaccompagnon")),"audio_revision":if revision.len()==40 && revision.bytes().all(|byte|byte.is_ascii_hexdigit()) {revision} else {"unknown"},"local_changes":embedded["local_changes"].as_bool(),"os":std::env::consts::OS,"arch":std::env::consts::ARCH})
}
fn route(path: &str) -> String {
    let path = path.split(['?', '#']).next().unwrap_or("");
    let Some((prefix, rest)) = ["/api/me/v1/", "/api/admin/v1/", "/api/auth/v1/", "/api/v1/"]
        .into_iter()
        .find_map(|prefix| path.strip_prefix(prefix).map(|rest| (prefix, rest)))
    else {
        return "other".into();
    };
    if prefix == "/api/admin/v1/"
        && matches!(
            rest,
            "network-audio/discover"
                | "network-audio/inspect"
                | "network-audio/play"
                | "network-audio/stop"
        )
    {
        return path.into();
    }
    let mut parts = rest.split('/');
    let root = label(
        parts.next().unwrap_or(""),
        &[
            "session",
            "password",
            "status",
            "library",
            "roots",
            "accounts",
            "tasks",
            "source-review",
            "network-audio",
            "presentation",
            "stats",
            "doctor",
            "analysis",
            "album",
            "artist",
            "track",
            "lyrics",
            "booklets",
            "waveform",
            "query",
            "labels",
            "label",
            "missing",
            "parental",
            "annotation",
            "annotations",
            "preferences",
            "moods",
            "m3u",
            "m3u-files",
            "collections",
            "collection",
            "search",
            "achievements",
            "album-listening",
            "home-statistics",
            "listen-later",
            "history",
            "background-priority",
            "mood-features",
            "check",
            "analyze",
            "generate",
            "spectrum",
            "scan",
            "fetch",
            "exports",
            "folders",
            "playback",
        ],
    );
    if root == "other" {
        return root.into();
    }
    let suffix = if root == "presentation" && parts.clone().next() == Some("playback") {
        "/playback"
    } else if parts.next().is_some() {
        "/…"
    } else {
        ""
    };
    format!("{prefix}{root}{suffix}")
}
fn code(value: &str) -> &str {
    label(
        value,
        &[
            "network_audio_busy",
            "network_audio_unavailable",
            "network_audio_discovery_failed",
            "request_limit",
            "transport_error",
            "tls_failure",
            "request_timeout",
            "request_failed",
            "playback_busy",
            "authentication_busy",
            "inspection_busy",
            "personal_busy",
            "store_busy",
            "store_error",
            "accounts_unavailable",
            "user_unavailable",
            "album_profile_busy",
            "album_normalization_busy",
            "album_normalization_failed",
            "enrichment_playback_busy",
            "album_profile_unavailable",
            "waveform_busy",
            "unauthorized",
            "forbidden",
            "session_limit",
            "login_limited",
            "authentication_expired",
            "server_shutdown",
            "invalid_start",
            "invalid_control",
            "source_changed",
            "source_unavailable",
            "track_not_found",
            "decode_failed",
            "unsupported_dsd_output",
            "history_failed",
            "profile_failed",
            "profile_owned",
            "invalid_query",
            "invalid_body",
            "queue_changed",
            "stream_failed",
        ],
    )
}
pub(super) fn http(
    method: &str,
    path: &str,
    status: Option<u16>,
    raw_code: Option<&str>,
    elapsed: Duration,
) -> Value {
    json!({"category":"http","method":label(method,&["GET","POST","PUT","PATCH","DELETE","HEAD","WS"]),"route":route(path),"status":status.filter(|status|(100..=599).contains(status)),"code":raw_code.map(code),"elapsed_ms":elapsed.as_millis().min(86_400_000) as u64})
}
pub(super) fn request_failure(method: &str, path: &str, error: &str) -> Value {
    let code = match error {
        "Opération native non prise en charge." => "unsupported_operation",
        "Session remplacée ou déconnectée. Reconnectez-vous." => "stale_session",
        "Connectez-vous à Aède." => "not_connected",
        "Origine de bibliothèque invalide." => "invalid_source",
        "Session native indisponible." => "native_session_unavailable",
        "Opération native interrompue." => "native_interrupted",
        _ => "request_failed",
    };
    json!({"category":"request","stage":"native_bridge","method":label(method,&["GET","POST","PUT","PATCH","DELETE","HEAD"]),"route":route(path),"code":code})
}
// Keep device identifiers, IR samples and track references out of local and exported journals.
fn dsp_summary(profile: &Value) -> Value {
    let db = |key: &str| {
        profile[key]
            .as_f64()
            .filter(|value| (-12.0..=12.0).contains(value))
    };
    let eq = &profile["equalizer"];
    let known_profile = db("bass").is_some() && db("treble").is_some() && db("preamp").is_some();
    json!({
        "bass":db("bass"), "treble":db("treble"), "preamp":db("preamp"),
        "eq_enabled":eq["enabled"].as_bool().or(known_profile.then_some(false)), "parametric_slots":eq["band_count"].as_u64().filter(|n| (1..=32).contains(n)),
        "true_peak":profile["true_peak"].as_bool().or(known_profile.then_some(false)),
        "crossfeed":profile["crossfeed"].as_f64().filter(|v| (0.0..=1.0).contains(v)).or(known_profile.then_some(0.0))
    })
}

fn dsp_configuration(value: &Value) -> Value {
    use aede_audio::playback::{BUFFER_MS_LIMITS, OUTPUT_RATES};
    let integer = |key: &str| value[key].as_u64().and_then(|n| u32::try_from(n).ok());
    let mode = aede_audio::dsp::equalizer::Mode::ALL
        .into_iter()
        .map(|mode| mode.as_str())
        .find(|mode| Some(*mode) == value["eq_mode"].as_str());
    json!({
        "buffer_ms": integer("buffer_ms").filter(|n| (BUFFER_MS_LIMITS[0]..=BUFFER_MS_LIMITS[1]).contains(n)),
        "requested_rate": integer("requested_rate").filter(|rate| OUTPUT_RATES.contains(rate)),
        "eq_mode": mode,
        "channels_linked": value["channels_linked"].as_bool(),
    })
}

pub(super) fn playback(snapshot: &Value) -> Value {
    let queue_length = snapshot["queue"]
        .as_array()
        .map(|queue| queue.len() as u64)
        .or_else(|| snapshot["queue_length"].as_u64())
        .filter(|length| *length <= 4096);
    json!({
        "category": "playback",
        "dsp": dsp_summary(&snapshot["dsp_settings"]),
        "dsp_configuration": dsp_configuration(&snapshot["dsp_configuration"]),
        "transport": label(text(snapshot,"transport"), &["pcm", "integer", "dop"]),
        "ramp_ms": snapshot["ramp_ms"].as_u64().filter(|n| *n <= 10000),
        "status": label(text(snapshot,"status"), &["idle", "connecting", "playing", "paused", "ended", "error"]),
        "policy": label(text(snapshot,"policy"), &["without-effects", "dsp", "dop", "bit-perfect", "hqplayer"]),
        "rate": snapshot["sample_rate"].as_u64().filter(|rate| (8000..=24_576_000).contains(rate)),
        "underrun_frames": snapshot["underrun_frames"].as_u64(),
        "history_confirmed": snapshot["history_confirmed"].as_bool(),
        "has_error": snapshot["error"].as_str().is_some_and(|value| !value.is_empty()),
        "dsp_processing_active": snapshot["dsp_processing_active"].as_bool(),
        "normalization": label(text(&snapshot["dsp_settings"], "normalize"), &["off", "track", "album"]),
        "repeat": label(text(snapshot,"repeat"), &["off", "one", "all"]),
        "index": snapshot["index"].as_u64().filter(|index| *index < 4096),
        "queue_length": queue_length
    })
}
pub(super) fn ipc(command: &str, outcome: &str, elapsed_ms: u64) -> Value {
    let command = label(
        command,
        &[
            "playback_start",
            "playback_control",
            "playback_append",
            "playback_devices",
            "playback_state",
            "playback_profile",
            "playback_worker",
            "playback_presets",
            "playback_impulse",
            "dsp_apply_profile",
            "dsp_apply_settings",
            "airplay_receiver",
            "airplay_presentation",
            "airplay_sound_settings",
            "airplay_display_settings",
            "hqplayer_connect",
            "hqplayer_disconnect",
            "hqplayer_connection_failure",
            "radio_directory_click",
            "googlecast_discovery",
            "upnp_discovery",
            "googlecast_receiver",
            "upnp_receiver",
            "openhome_receiver",
            "slimproto_receiver",
            "local_start",
            "local_stop",
            "local_status",
            "aede_login",
            "aede_logout",
            "aede_request",
            "aede_sync",
            "radio_start",
            "radio_stop",
            "podcast_start",
            "room_capture",
            "room_capture_cancel",
        ],
    );
    let outcome = label(
        outcome,
        &[
            "started",
            "ok",
            "error",
            "cancelled",
            "running",
            "stopping",
            "completed",
            "stopped",
            "stop_unconfirmed",
            "failed",
            "replaced",
            "released",
            "tls_failed",
            "unreachable",
            "unsupported_media",
            "session_changed",
            "receiver_busy",
            "timeout",
            "receiver_refused",
            "media_failed",
            "worker_failed",
            "receiver_failed",
            "invalid_address",
            "invalid_response",
        ],
    );
    json!({"category":"ipc","command":command,"outcome":outcome,"elapsed_ms":elapsed_ms.min(86_400_000)})
}
pub(super) fn lifecycle(raw_code: &str) -> Value {
    json!({"category":"lifecycle","code":label(raw_code,&["startup","shutdown","frontend_error","unhandled_rejection","native_panic","local_engine_start","local_engine_ready","local_engine_stopped","local_engine_failed"])})
}
fn source_file<'a>(file: &'a str, suffixes: &[&str]) -> &'a str {
    let name = file
        .split(['?', '#'])
        .next()
        .unwrap_or("")
        .rsplit(['/', '\\'])
        .next()
        .unwrap_or("");
    if suffixes.iter().any(|suffix| name.ends_with(suffix))
        && name.len() <= 128
        && name
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
    {
        name
    } else {
        "unknown"
    }
}
pub(super) fn panic(file: &str, line: u32) -> Value {
    json!({"category":"panic","file":source_file(file,&[".rs"]),"line":line})
}
pub(super) fn frontend(name: &str, file: &str, line: u32, column: u32) -> Value {
    json!({"category":"frontend","kind":label(name,&["Error","TypeError","RangeError","SyntaxError","ReferenceError","URIError","EvalError","DOMException"]),"file":source_file(file,&[".js",".ts",".tsx"]),"line":line,"column":column})
}
pub(super) fn clean_entry(entry: &Value) -> Result<Value, String> {
    let event = &entry["event"];
    let at = entry["at"]
        .as_u64()
        .filter(|at| *at <= 8_640_000_000_000_000)
        .ok_or("Journal de diagnostic invalide.")?;
    let event = match text(event, "category") {
        #[cfg(target_os = "macos")]
        "chromecast" => super::cast::clean(event)?,
        "http" => http(
            text(event, "method"),
            text(event, "route"),
            event["status"]
                .as_u64()
                .and_then(|value| u16::try_from(value).ok()),
            event["code"].as_str(),
            Duration::from_millis(event["elapsed_ms"].as_u64().unwrap_or(0)),
        ),
        "request" => {
            let code = label(
                text(event, "code"),
                &[
                    "unsupported_operation",
                    "stale_session",
                    "not_connected",
                    "invalid_source",
                    "native_session_unavailable",
                    "native_interrupted",
                    "request_failed",
                ],
            );
            let mut cleaned = request_failure(text(event, "method"), text(event, "route"), "");
            cleaned["code"] = code.into();
            cleaned
        }
        "frontend" => frontend(
            text(event, "kind"),
            text(event, "file"),
            event["line"]
                .as_u64()
                .and_then(|value| u32::try_from(value).ok())
                .unwrap_or(0),
            event["column"]
                .as_u64()
                .and_then(|value| u32::try_from(value).ok())
                .unwrap_or(0),
        ),
        "panic" => panic(
            text(event, "file"),
            event["line"]
                .as_u64()
                .and_then(|line| u32::try_from(line).ok())
                .unwrap_or(0),
        ),
        "ipc" => ipc(
            text(event, "command"),
            text(event, "outcome"),
            event["elapsed_ms"].as_u64().unwrap_or(0),
        ),
        "lifecycle" => lifecycle(text(event, "code")),
        "playback" => {
            let snapshot = json!({"dsp_configuration":event["dsp_configuration"],"status":event["status"],"policy":event["policy"],"sample_rate":event["rate"],"underrun_frames":event["underrun_frames"],"history_confirmed":event["history_confirmed"],"error":if event["has_error"]==true {"redacted"}else{""},"dsp_processing_active":event["dsp_processing_active"],"transport":event["transport"],"ramp_ms":event["ramp_ms"],"dsp_settings":{"normalize":event["normalization"],"bass":event["dsp"]["bass"],"treble":event["dsp"]["treble"],"preamp":event["dsp"]["preamp"],"equalizer":{"enabled":event["dsp"]["eq_enabled"],"band_count":event["dsp"]["parametric_slots"]},"true_peak":event["dsp"]["true_peak"],"crossfeed":event["dsp"]["crossfeed"]},"repeat":event["repeat"],"index":event["index"],"queue_length":event["queue_length"]});
            playback(&snapshot)
        }
        "build" => header(
            text(event, "app"),
            &json!({"aede":event["aede"],"flaccompagnon":event["analysis"],"audio_revision":event["audio_revision"],"local_changes":event["local_changes"]}),
        ),
        _ => return Err("Journal de diagnostic invalide.".into()),
    };
    Ok(json!({"at":at,"event":event}))
}

#[cfg(test)]
#[path = "diagnostic_events_tests.rs"]
mod tests;

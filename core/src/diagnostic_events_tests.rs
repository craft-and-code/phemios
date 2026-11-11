use super::*;
#[test]
fn diagnostics_discard_credentials_paths_queries_bodies_and_remote_error_text() {
    let secret = "private-library-account-token";
    let request = http(
        "GET",
        &format!("/api/me/v1/m3u/{secret}/playback?token={secret}"),
        Some(503),
        Some(secret),
        Duration::from_millis(42),
    );
    assert_eq!(request["route"], "/api/me/v1/m3u/…");
    assert_eq!(request["code"], "other");
    assert_eq!(request["elapsed_ms"], 42);
    assert!(!request.to_string().contains(secret));
    assert_eq!(
        http(
            "GET",
            "/api/me/v1/playback",
            Some(503),
            Some("request_limit"),
            Duration::ZERO
        )["code"],
        "request_limit"
    );
    assert_eq!(
        http(
            "GET",
            "/api/me/v1/playback",
            Some(503),
            Some("playback_busy"),
            Duration::ZERO
        )["code"],
        "playback_busy"
    );
    let audio = playback(
        &json!({"reference":secret,"device":secret,"error":secret,"status":"error","policy":"dsp","sample_rate":48000,"underrun_frames":128,"history_confirmed":false,"dsp_settings":{"impulse":secret,"normalize":"album"}}),
    );
    assert_eq!(audio["rate"], 48000);
    assert_eq!(audio["underrun_frames"], 128);
    assert_eq!(audio["normalization"], "album");
    assert!(!audio.to_string().contains(secret));
    assert!(!ipc(secret, secret, u64::MAX).to_string().contains(secret));
    assert!(
        !header(
            secret,
            &json!({"aede":secret,"local_working_tree":secret,"audio_revision":secret})
        )
        .to_string()
        .contains(secret)
    );
}
#[test]
fn retained_records_are_sanitized_again_before_export() {
    let entry = json!({"at":1,"event":{"category":"http","method":"GET","route":"/api/me/v1/track/secret?key=secret","code":"secret","status":503,"elapsed_ms":1,"body":"secret"},"private":"secret"});
    let clean = clean_entry(&entry).unwrap();
    assert!(!clean.to_string().contains("secret"));
    assert_eq!(clean["event"]["route"], "/api/me/v1/track/…");
    assert!(clean_entry(&json!({"at":1,"event":{"category":"secret"}})).is_err());
}

#[test]
fn audio_diagnostics_read_the_shared_profile_document_and_strip_panic_paths() {
    let mut profile = aede_audio::playback::PlaybackProfile::neutral();
    profile.normalize = aede_audio::playback::Normalization::Album;
    let value =
        playback(&json!({"status":"playing","policy":"dsp","dsp_settings":profile.value()}));
    assert_eq!(value["normalization"], "album");
    let location = panic("/private/compiler/source/decoder.rs", 42);
    assert_eq!(location["file"], "decoder.rs");
    assert_eq!(location["line"], 42);
    assert!(!location.to_string().contains("/private"));
}

#[test]
fn queue_diagnostics_keep_only_bounded_consumed_index_repeat_and_length() {
    let event = playback(&json!({
        "status":"playing", "repeat":"all", "index":1,
        "queue":[0,1], "reference":"private-track", "tracks":["private-a","private-b"]
    }));
    assert_eq!(event["index"], 1);
    assert_eq!(event["repeat"], "all");
    assert_eq!(event["queue_length"], 2);
    assert!(!event.to_string().contains("private"));
    assert_eq!(
        clean_entry(&json!({"at":1,"event":event})).unwrap()["event"],
        event
    );
    let invalid = playback(&json!({"index":4096,"repeat":"private","queue_length":"private"}));
    assert!(invalid["index"].is_null());
    assert!(invalid["queue_length"].is_null());
    assert_eq!(invalid["repeat"], "other");
}

#[test]
fn javascript_faults_keep_a_source_location_without_the_page_or_exception_payload() {
    let fault = frontend(
        "TypeError",
        "https://private-host/private-user/app-123.js?token=secret",
        11,
        7,
    );
    assert_eq!(fault["kind"], "TypeError");
    assert_eq!(fault["file"], "app-123.js");
    assert_eq!(fault["line"], 11);
    assert_eq!(fault["column"], 7);
    for private in ["private-host", "private-user", "secret"] {
        assert!(!fault.to_string().contains(private));
    }
    assert_eq!(
        frontend("private-error", "secret.log", 0, 0)["kind"],
        "other"
    );
    assert_eq!(
        frontend("private-error", "secret.log", 0, 0)["file"],
        "unknown"
    );
}

#[test]
fn audio_worker_outcomes_survive_sanitizing_and_retained_times_fit_the_live_console() {
    let event = ipc("playback_worker", "error", 15);
    assert_eq!(event["command"], "playback_worker");
    let entry = json!({"at": 1, "event": event});
    assert_eq!(
        clean_entry(&entry).unwrap()["event"]["command"],
        "playback_worker"
    );
    assert!(clean_entry(&json!({"at": u64::MAX, "event": event})).is_err());
}

#[test]
fn native_refusals_keep_route_and_reason_without_error_payloads() {
    let event = request_failure(
        "GET",
        "/api/v1/library",
        "Opération native non prise en charge.",
    );
    assert_eq!(event["route"], "/api/v1/library");
    assert_eq!(event["code"], "unsupported_operation");
    assert_eq!(event["stage"], "native_bridge");
    assert_eq!(
        clean_entry(&json!({"at":1,"event":event})).unwrap()["event"],
        event
    );
    let private = request_failure(
        "GET",
        "/api/me/v1/track/private?token=secret",
        "private server exception secret",
    );
    assert!(!private.to_string().contains("secret"));
    assert!(!private.to_string().contains("private"));
    assert_eq!(private["code"], "request_failed");
}

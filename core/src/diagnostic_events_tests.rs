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

#[test]
fn receiver_and_dsp_diagnostics_survive_retained_export_without_arguments() {
    let request = http(
        "POST",
        "/api/admin/v1/network-audio/play?key=private",
        Some(409),
        Some("network_audio_busy"),
        Duration::ZERO,
    );
    assert_eq!(request["route"], "/api/admin/v1/network-audio/play");
    assert_eq!(request["code"], "network_audio_busy");
    assert_eq!(
        route("/api/admin/v1/network-audio/private"),
        "/api/admin/v1/network-audio/…"
    );
    let event = playback(
        &json!({"status":"playing", "policy":"dsp", "transport":"pcm","ramp_ms":80,"dsp_settings":{"bass":3,"treble":-4,"preamp":-2,"equalizer":{"enabled":true,"band_count":6},"impulse":"private/path"}}),
    );
    assert_eq!(event["dsp"]["bass"], 3.);
    assert_eq!(event["dsp"]["treble"], -4.);
    assert_eq!(event["dsp"]["preamp"], -2.);
    assert_eq!(event["dsp"]["parametric_slots"], 6);
    assert_eq!(event["transport"], "pcm");
    assert_eq!(event["ramp_ms"], 80);
    for (command, outcome) in [
        ("airplay_sound_settings", "ok"),
        ("hqplayer_connect", "error"),
        ("googlecast_receiver", "stop_unconfirmed"),
        ("upnp_receiver", "replaced"),
        ("dsp_apply_profile", "ok"),
    ] {
        let row = ipc(command, outcome, 100);
        assert_eq!(row["command"], command);
        assert_eq!(row["outcome"], outcome);
        assert_eq!(
            clean_entry(&json!({"at":1,"event":row})).unwrap()["event"],
            row
        );
    }
    for row in [event, request] {
        assert!(!row.to_string().contains("private"));
        assert_eq!(
            clean_entry(&json!({"at":1,"event":row})).unwrap()["event"],
            row
        );
    }
}

#[test]
fn retained_dsp_configuration_keeps_the_requested_buffer_and_eq_mode_without_unknown_data() {
    for ms in [100, 500] {
        let configuration = json!({"buffer_ms":ms,"requested_rate":96000,"eq_mode":"graphic_31","channels_linked":false});
        let mut incoming = configuration.clone();
        incoming["filename"] = json!("private");
        let snapshot = playback(&json!({"dsp_configuration":incoming}));
        assert_eq!(snapshot["dsp_configuration"], configuration);
        assert_eq!(
            clean_entry(&json!({"at":1,"event":snapshot})).unwrap()["event"],
            snapshot
        );
    }
    assert_eq!(
        dsp_configuration(&json!({"buffer_ms":-1,"requested_rate":43,"eq_mode":"private"})),
        dsp_configuration(&Value::Null)
    );
}

#[cfg(target_os = "macos")]
#[test]
fn chromecast_failure_survives_export_with_separate_load_and_stop_evidence() {
    let mut delivery = crate::presentation_server::DeliveryReport::default();
    delivery.index.sent = 1;
    delivery.variant.requested = 2;
    let receiver = serde_json::from_value(json!({
        "elapsedMs":99,"mediaStatusCount":1,"lastPlayerState":"IDLE/LOADING",
        "playback":{"kind":"LOAD_FAILED","reason":"GENERIC_LOAD_ERROR","detailedErrorCode":411,"playerErrorCode":4017},
        "stop":{"kind":"INVALID_REQUEST","reason":"INVALID_MEDIA_SESSION_ID"}
    })).unwrap();
    let event = crate::diagnostics::cast::finished(
        Duration::from_millis(442),
        false,
        true,
        true,
        &delivery,
        &receiver,
    );
    assert_eq!(event["receiver"]["playback"]["detailedErrorCode"], 411);
    assert_eq!(
        event["receiver"]["stop"]["reason"],
        "INVALID_MEDIA_SESSION_ID"
    );
    assert_eq!(event["receiver"]["lastPlayerState"], "IDLE/LOADING");
    assert_eq!(event["elapsed_ms"], 442);
    assert_eq!(event["delivery"]["variant"]["requested"], 2);

    let mut retained = event.clone();
    retained["url"] = json!("private");

    retained["delivery"]["index"]["filename"] = json!("private");
    let clean = clean_entry(&json!({"at":10,"event":retained})).unwrap();
    assert_eq!(clean["event"], event);
    retained["receiver"]["playback"]["kind"] = json!("private");
    let clean = clean_entry(&json!({"at":10,"event":retained}));
    assert!(clean.is_err());
    let legacy = json!({"category":"chromecast","delivery":delivery,"failure":"LOAD_FAILED",
        "started":false,"replace":false,"elapsed_ms":4508,"stop_unconfirmed":true});
    let migrated = clean_entry(&json!({"at":10,"event":legacy})).unwrap();
    assert_eq!(
        migrated["event"]["receiver"]["playback"]["kind"],
        "LOAD_FAILED"
    );
    assert_eq!(migrated["event"]["delivery"]["index"]["sent"], 1);
}

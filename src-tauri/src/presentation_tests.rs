use super::*;
#[test]
fn stale_frontend_lease_cancels_its_exact_capture_without_waiting_for_a_gui_callback() {
    let cancelled = Arc::new(AtomicBool::new(false));
    let seen = Arc::new(Mutex::new(Instant::now() - Duration::from_secs(31)));
    lease(u64::MAX, seen, cancelled.clone(), None, None);
    let deadline = Instant::now() + Duration::from_secs(2);
    while !cancelled.load(Ordering::Acquire) && Instant::now() < deadline {
        std::thread::sleep(Duration::from_millis(10));
    }
    assert!(cancelled.load(Ordering::Acquire));
}
#[test]
fn receiver_targets_are_literal_local_ipv4_endpoints() {
    assert!(endpoint("192.168.1.20:8009").is_ok());
    for invalid in [
        "example.org:8009",
        "8.8.8.8:8009",
        "192.168.1.20:0",
        "http://192.168.1.20:8009",
    ] {
        assert!(endpoint(invalid).is_err());
    }
}

#[test]
fn route_picker_anchor_stays_inside_the_main_window() {
    let default = route_anchor(None).unwrap();
    assert_eq!((default.x, default.y), (0.5, 0.5));
    assert!(route_anchor(Some(RouteAnchor { x: 0.9, y: 0.1 })).is_ok());
    for (x, y) in [
        (f64::NAN, 0.0),
        (0.0, f64::INFINITY),
        (-0.1, 0.5),
        (0.5, 1.1),
    ] {
        assert!(route_anchor(Some(RouteAnchor { x, y })).is_err());
    }
}

#[test]
fn failed_cast_start_reports_the_observed_delivery_stage_without_private_details() {
    let mut report = DeliveryReport::default();
    let missing = cast_failure("LOAD_FAILED", &report, false, false);
    assert!(missing.starts_with("LOAD_FAILED"));
    assert!(missing.contains("depuis le Mac"));
    report.index = ResourceGets {
        requested: 1,
        sent: 1,
    };
    assert!(
        cast_failure("LOAD_FAILED", &report, false, false)
            .contains("aucune demande GET pour la playlist des fragments")
    );
    report.variant = ResourceGets {
        requested: 1,
        sent: 0,
    };
    assert!(
        cast_failure("LOAD_FAILED", &report, false, false).contains("Son envoi n’a pas abouti")
    );
    report.variant.sent = 1;
    assert!(
        cast_failure("LOAD_FAILED", &report, false, false)
            .contains("aucune demande GET pour un fragment")
    );
    report.init.requested = 1;
    assert!(
        cast_failure("LOAD_FAILED", &report, false, false)
            .contains("demandé le fichier d’initialisation")
    );
    report.init.sent = 1;
    assert!(
        cast_failure("LOAD_FAILED", &report, false, false)
            .contains("envoyé le fichier d’initialisation")
    );
    report.fragments.requested = 1;
    let failed_write = cast_failure("LOAD_FAILED", &report, false, false);
    assert!(failed_write.contains("Aucun envoi de fragment n’a abouti"));
    assert!(failed_write.contains("index 1/1, variante 1/1, initialisation 1/1, fragments 1/0"));
    report.fragments.sent = 1;
    assert!(
        cast_failure("LOAD_FAILED", &report, false, false).contains("pas confirmé leur lecture")
    );
    report.variant = ResourceGets::default();
    assert!(cast_failure("LOAD_FAILED", &report, false, false).contains("envoyé des fragments"));
    assert!(
        cast_failure("PLAYBACK_ERROR", &report, false, true)
            .contains("avait confirmé le démarrage")
    );
}
#[test]
fn an_occupied_receiver_explains_the_explicit_replacement_instead_of_a_network_failure() {
    let original = "Google Cast already has an application session; use --replace only to explicitly replace its playback";
    let message = cast_failure(original, &DeliveryReport::default(), false, false);
    assert!(message.starts_with(original));
    assert!(message.contains("Remplacer une lecture déjà présente sur ce téléviseur"));
    assert!(!message.contains("n’a pas été envoyée"));
    assert!(message.contains("tentative : non"));
    let replaced = cast_failure(original, &DeliveryReport::default(), true, false);
    assert!(replaced.contains("tentative : oui"));
    assert!(!replaced.contains("cochez"));
}

#[test]
fn retains_capture_and_receiver_failures_without_reporting_a_deliberate_stop_as_a_capture_error() {
    let receiver = Err("LOAD_FAILED · HTTP GET (demandés/envoyés)".to_owned());
    let cause = "Le flux vidéo a été interrompu trop longtemps.";
    assert_eq!(
        failure_status(&json!({"stopped":true, "error":cause}), Some(&receiver)),
        Some(format!(
            "LOAD_FAILED · HTTP GET (demandés/envoyés) · {cause}"
        ))
    );
    assert_eq!(
        failure_status(&json!({"stopped":true, "error":cause}), None).as_deref(),
        Some(cause)
    );
    assert_eq!(
        failure_status(&json!({"stopped":true, "error":"Partage arrêté."}), None),
        None
    );
    assert_eq!(
        failure_status(&json!({"error":"Partage arrêté."}), Some(&receiver)).as_deref(),
        receiver.as_ref().err().map(String::as_str)
    );
}

#[test]
fn content_modes_refuse_ambiguous_or_unsupported_capture_requests() {
    assert_eq!(share_content(false, None, None).unwrap(), (false, false));
    assert_eq!(
        share_content(false, None, Some(true)).unwrap(),
        (false, true)
    );
    assert_eq!(
        share_content(true, Some(true), None).unwrap(),
        (true, false)
    );
    assert_eq!(
        share_content(true, None, Some(true)).unwrap(),
        (false, true)
    );
    for (airplay, audio, playback) in [(true, true, true), (false, true, false)] {
        assert!(share_content(airplay, Some(audio), Some(playback)).is_err());
    }
}

#[test]
fn tv_window_identity_is_exact_and_cannot_address_the_main_window() {
    assert_eq!(
        television_label(&"ab".repeat(16)).unwrap(),
        format!("television-{}", "ab".repeat(16))
    );
    for key in [
        "",
        "main",
        "television",
        "../main",
        "ab",
        "zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz",
    ] {
        assert!(television_label(key).is_err());
    }
}

#[test]
fn receiver_failures_retain_the_exact_lossless_format_without_private_source_details() {
    let native = json!({"error":"", "audio":{"codec":"FLAC","sample_rate":192000,"bits":32,"channels":8,"mask":0x63f}});
    let result = Err("LOAD_FAILED".to_owned());
    let error = failure_status(&native, Some(&result)).unwrap();
    assert!(error.starts_with("LOAD_FAILED"));
    assert!(error.contains("FLAC, 192000 Hz, 32 bits, 8 canaux"));
    assert!(error.contains("Aucun repli"));
}

#[test]
fn an_owned_stop_keeps_the_slot_busy_after_its_worker_moves_to_the_retirement_task() {
    let session = Session {
        pcm: None,
        id: u64::MAX,
        airplay: true,
        direct_airplay: None,
        bind: Ipv4Addr::LOCALHOST,
        server: None,
        delivery: Arc::new(PresentationDelivery::default()),
        cancelled: Arc::new(AtomicBool::new(true)),
        retiring: Arc::new(AtomicBool::new(true)),
        started: Arc::new(AtomicBool::new(false)),
        worker: None,
        result: Arc::new(Mutex::new(None)),
        seen: Arc::new(Mutex::new(Instant::now())),
    };
    assert!(session.has_work());
    session.retiring.store(false, Ordering::Release);
    assert!(!session.has_work());
}

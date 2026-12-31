use super::*;

fn settings(topics: &[&str]) -> DjPreview {
    serde_json::from_value(json!({
        "character": "solange",
        "style": "metal",
        "placement": "over_intro",
        "length": "short",
        "language": "fr",
        "topics": topics,
    }))
    .unwrap()
}

#[test]
fn fictional_programme_uses_the_selected_voice_and_only_the_selected_topics() {
    let payload = prompt(&settings(&["weather", "notes"]), DjContext::Fictional).unwrap();
    assert_eq!(payload["language"], "French");
    assert!(
        payload["placement"]
            .as_str()
            .unwrap()
            .starts_with("Over the intro")
    );
    assert!(
        payload["editorial_style"]
            .as_str()
            .unwrap()
            .starts_with("Metal radio")
    );
    assert!(payload["host"].as_str().unwrap().contains("heures creuses"));
    assert_eq!(payload["length"], "At most 22 words in total.");
    let facts = payload["facts"].as_object().unwrap();
    assert_eq!(facts.len(), 4);
    assert_eq!(facts["weather"]["celsius"], 12);
    assert!(facts["sample_personal_note"].is_object());
    assert!(facts["next"].is_object());
}

#[test]
fn queue_preview_uses_only_the_supplied_public_labels_even_with_private_topics_selected() {
    let context = serde_json::from_value(json!({
        "kind": "queue",
        "current": {"title": "Signal 87", "artist": "Quartz Parade"},
        "next": {"title": "Echo", "artist": "Boreal"}
    }))
    .unwrap();
    let payload = prompt(&settings(&["notes", "calendar", "catalogue"]), context).unwrap();
    assert_eq!(
        payload["facts"],
        json!({
            "current": {"title": "Signal 87", "artist": "Quartz Parade"},
            "next": {"title": "Echo", "artist": "Boreal"}
        })
    );

    let private_field = json!({
        "kind": "queue",
        "current": {"title": "Signal 87", "artist": "Quartz Parade", "notes": "private"}
    });
    assert!(serde_json::from_value::<DjContext>(private_field).is_err());
}

#[test]
fn invalid_preview_data_is_refused_before_calling_the_provider() {
    assert!(prompt(&settings(&["notes"; 8]), DjContext::Fictional).is_err());
    let context = DjContext::Queue {
        current: DjTrack {
            title: "a".repeat(513),
            artist: "Boreal".into(),
        },
        next: None,
    };
    assert!(prompt(&settings(&[]), context).is_err());
}

#[test]
fn plain_script_uses_the_saved_text_endpoint_without_model_tools() {
    let (config, provider) = super::super::tests::local_provider(|request| {
        assert!(request.get("tools").is_none());
        assert!(request.get("response_format").is_none());
        let brief: Value =
            serde_json::from_str(request["messages"][1]["content"].as_str().unwrap()).unwrap();
        assert_eq!(brief["facts"]["current"]["title"], "Signal 87");
        assert_eq!(brief["facts"]["weather"]["celsius"], 12);
        assert!(brief["facts"].get("calendar").is_none());
        json!({
            "choices":[{"finish_reason":"stop","message":{"content":"  On garde le signal sous la pluie.  "}}]
        })
    });
    let text = preview_dj(&config, settings(&["weather"]), DjContext::Fictional).unwrap();
    assert_eq!(text, "On garde le signal sous la pluie.");
    provider.join().unwrap();
}

#[test]
fn conversation_uses_distinct_hosts_keeps_listener_text_in_data_and_varies_the_take() {
    let mut preview = settings(&[]);
    let solo = prompt(&preview, DjContext::Fictional).unwrap();
    assert!(solo.get("partner").is_none());
    preview.partner = Some(Character::Grumbler);
    preview.listener = "Encore ?".into();
    preview.recent.push(Turn {
        listener: "Tu aimes ce titre ?".into(),
        script: "J'y reviens.".into(),
    });
    preview.take = 1;
    let (config, provider) = super::super::tests::local_provider(move |request| {
        let messages = &request["messages"];
        assert!(
            !messages[0]["content"]
                .as_str()
                .unwrap()
                .contains("Encore ?")
        );
        let brief: Value = serde_json::from_str(messages[1]["content"].as_str().unwrap()).unwrap();
        assert_ne!(brief["host"], brief["partner"]);
        assert_ne!(brief["angle"], solo["angle"]);
        assert_eq!(brief["recent"][0]["script"], "J'y reviens.");
        assert_eq!(brief["listener_message"], "Encore ?");
        json!({"choices":[{"message":{"content":"A: Tu as dit encore ?\nB: J’ai dit d’accord. C’est différent."}}]})
    });
    let text = preview_dj(&config, preview, DjContext::Fictional).unwrap();
    assert_eq!(
        text,
        "Solange — Tu as dit encore ?\nLe Grognon — J’ai dit d’accord. C’est différent."
    );
    provider.join().unwrap();
}

#[test]
fn refuses_self_interviews_long_or_hidden_input_and_oversized_history() {
    let mut preview = settings(&[]);
    preview.partner = Some(preview.character);
    assert!(prompt(&preview, DjContext::Fictional).is_err());
    preview.partner = None;
    for listener in ["é".repeat(401), "hidden\0text".to_owned()] {
        preview.listener = listener;
        assert!(prompt(&preview, DjContext::Fictional).is_err());
    }
    preview.listener.clear();
    preview.recent = (0..4)
        .map(|_| Turn {
            listener: String::new(),
            script: "One.".into(),
        })
        .collect();
    assert!(prompt(&preview, DjContext::Fictional).is_err());
}

#[test]
fn scripts_drop_wrappers_and_reject_repeats_and_broken_duets() {
    let host = Character::Solange;
    assert_eq!(
        output::script("Solange : « À ton tour. »", Language::Fr, host, None, &[]).unwrap(),
        "À ton tour."
    );
    let recent = [Turn {
        listener: String::new(),
        script: "À ton tour.".into(),
    }];
    assert!(output::script("À TON TOUR !", Language::Fr, host, None, &recent).is_err());
    for bad in [
        "A: Seul.",
        "A: Un\nA: Deux",
        "A: Un\nB: ",
        "B: Mauvais\nA: Ordre",
    ] {
        assert!(output::script(bad, Language::Fr, host, Some(Character::Zed), &[]).is_err());
    }
    assert_eq!(
        output::script(
            "Solange : Une seconde ?\nZed : Deux.",
            Language::Fr,
            host,
            Some(Character::Zed),
            &[]
        )
        .unwrap(),
        "Solange — Une seconde ?\nZed — Deux."
    );
}

#[test]
fn all_six_profiles_and_nine_music_lenses_can_be_combined() {
    let mut voices = std::collections::BTreeSet::new();
    let mut lenses = std::collections::BTreeSet::new();
    for character in ["marceau", "solange", "professor", "kid", "grumbler", "zed"] {
        for style in [
            "open",
            "metal",
            "rock",
            "pop",
            "classical",
            "electronic",
            "jazz",
            "hip_hop",
            "chanson",
        ] {
            let input = serde_json::from_value(json!({
                "character":character,"style":style,"placement":"between","length":"standard",
                "language":"en","topics":[]
            }))
            .unwrap();
            let data = prompt(&input, DjContext::Fictional).unwrap();
            assert_eq!(data["language"], "English");
            voices.insert(data["host"].to_string());
            lenses.insert(data["editorial_style"].to_string());
        }
    }
    assert_eq!(voices.len(), 6);
    assert_eq!(lenses.len(), 9);
}

#[test]
fn active_profiles_override_only_the_selected_roles_and_preserve_the_fixed_system_contract() {
    let mut preview = settings(&[]);
    let original = prompt(&preview, DjContext::Fictional).unwrap();
    preview.direction = Some("Parle comme à un ami.".into());
    preview.partner_direction = Some("Reste bref.".into());
    assert!(prompt(&preview, DjContext::Fictional).is_err());
    preview.partner = Some(Character::Zed);
    let dialogue = prompt(&preview, DjContext::Fictional).unwrap();
    assert_eq!(dialogue["host"], "Parle comme à un ami.");
    assert_eq!(dialogue["partner"], "Reste bref.");
    assert_eq!(dialogue["host_name"], "Solange");
    assert_eq!(dialogue["partner_name"], "Zed");
    preview.direction = None;
    let restored = prompt(&preview, DjContext::Fictional).unwrap();
    assert_eq!(restored["host"], original["host"]);
    assert_eq!(restored["partner"], dialogue["partner"]);
    for bad in [" ".into(), "x".repeat(1201), "hide\0".into()] {
        preview.direction = Some(bad);
        assert!(prompt(&preview, DjContext::Fictional).is_err());
    }
}

#[test]
fn extra_directions_supplement_each_host_without_replacing_the_script_contract() {
    let mut request = json!({
        "character":"solange","style":"open","placement":"between","length":"short",
        "language":"fr","topics":[], "instructions":"  Évite les questions.  ",
        "partner":"zed", "partnerDirection":"Reste bref.", "partnerInstructions":"Un jeu de mots."
    });
    let preview = serde_json::from_value(request.clone()).unwrap();
    let (config, provider) = super::super::tests::local_provider(|request| {
        let messages = &request["messages"];
        assert!(
            !messages[0]["content"]
                .as_str()
                .unwrap()
                .contains("Évite les questions.")
        );
        let data: Value = serde_json::from_str(messages[1]["content"].as_str().unwrap()).unwrap();
        assert!(data["host"].as_str().unwrap().contains("heures creuses"));
        assert_eq!(data["host_instructions"], "Évite les questions.");
        assert_eq!(data["partner"], "Reste bref.");
        assert_eq!(data["partner_instructions"], "Un jeu de mots.");
        assert_eq!(data["listener_message"], "");
        json!({"choices":[{"message":{"content":"A: Le signal passe.\nB: Passe-moi le micro."}}]})
    });
    preview_dj(&config, preview, DjContext::Fictional).unwrap();
    provider.join().unwrap();

    request["partner"] = Value::Null;
    request["partnerDirection"] = Value::Null;
    let check = |value| {
        prompt(
            &serde_json::from_value(value).unwrap(),
            DjContext::Fictional,
        )
    };
    assert!(check(request.clone()).is_err());
    request["partnerInstructions"] = Value::Null;
    request["direction"] = json!("a".repeat(1200));
    request["instructions"] = json!("é".repeat(600));
    let solo = check(request.clone()).unwrap();
    assert!(solo.get("partner_instructions").is_none());
    for bad in [" ".into(), "x".repeat(601), "hide\0".into()] {
        request["instructions"] = json!(bad);
        assert!(check(request.clone()).is_err());
    }
}

#[test]
fn speaker_labels_preserve_colons_in_dialogue_and_require_actual_words() {
    let host = Character::Solange;
    let dialogue = |text| output::script(text, Language::Fr, host, Some(Character::Zed), &[]);
    let valid = "Solange — Il est 17:00.\nZed — Déjà ?";
    assert_eq!(dialogue(valid).unwrap(), valid);
    assert!(dialogue("A: ...\nB: ???").is_err());
    assert!(dialogue("A: Bonjour\nB: …").is_err());
    assert!(output::script("A: Oui.\nB: Non.", Language::Fr, host, None, &[]).is_err());
}

#[test]
fn the_station_language_is_explicit_even_with_opposite_language_directions() {
    for (language, expected, other) in [
        (Language::En, "English", "French"),
        (Language::Fr, "French", "English"),
    ] {
        let (config, provider) = super::super::tests::local_provider(move |request| {
            let messages = &request["messages"];
            let system = messages[0]["content"].as_str().unwrap();
            assert!(system.contains(&format!("in {expected} only")));
            assert!(!system.contains(other));
            let data: Value =
                serde_json::from_str(messages[1]["content"].as_str().unwrap()).unwrap();
            assert_eq!(data["language"], expected);
            assert_eq!(data["host"], format!("Speak {other}."));
            assert_eq!(
                data["partner_name"],
                if expected == "English" {
                    "The Professor"
                } else {
                    "Le Professeur"
                }
            );
            assert!(
                data["partner"]
                    .as_str()
                    .unwrap()
                    .starts_with(if expected == "English" {
                        "The Professor."
                    } else {
                        "Un détail"
                    })
            );
            assert_eq!(
                data["facts"]["weather"]["condition"],
                if expected == "English" {
                    "light rain"
                } else {
                    "pluie fine"
                }
            );
            assert_eq!(
                data["facts"]["calendar"]["event"],
                if expected == "English" {
                    "Record fair"
                } else {
                    "Bourse aux disques"
                }
            );
            let line = if expected == "English" {
                "A: Your turn.\nB: Already?"
            } else {
                "A: À toi.\nB: Déjà ?"
            };
            json!({"choices":[{"message":{"content":line}}]})
        });
        let mut preview = settings(&["calendar", "notes", "weather"]);
        preview.language = language;
        preview.direction = Some(format!("Speak {other}."));
        preview.partner = Some(Character::Professor);
        let text = preview_dj(&config, preview, DjContext::Fictional).unwrap();
        assert!(text.contains(if expected == "English" {
            "The Professor — Already?"
        } else {
            "Le Professeur — Déjà ?"
        }));
        provider.join().unwrap();
    }
}

#[test]
fn the_host_yields_to_listener_questions_and_keeps_intro_cues_short() {
    let mut preview = settings(&[]);
    let render = |preview: &DjPreview| prompt(preview, DjContext::Fictional).unwrap();
    let intro = render(&preview);
    preview.placement = Placement::Between;
    let link = render(&preview);
    assert_ne!(intro["angle"], link["angle"]);
    preview.listener = "Pourquoi ce disque ?".into();
    let question = render(&preview);
    assert_ne!(question["angle"], link["angle"]);
    preview.recent.push(Turn {
        listener: "Tu en penses quoi ?".into(),
        script: "Ce disque me plaît.".into(),
    });
    let follow_up = render(&preview);
    assert_ne!(follow_up["angle"], question["angle"]);
    assert_eq!(follow_up["listener_message"], "Pourquoi ce disque ?");
    assert_eq!(follow_up["recent"][0]["script"], "Ce disque me plaît.");
    preview.take += 1;
    assert_ne!(render(&preview)["angle"], follow_up["angle"]);
}

#[test]
fn a_duet_varies_its_exchange_without_swapping_profiles_or_borrowing_a_solo_cue() {
    let mut preview = settings(&[]);
    preview.placement = Placement::Between;
    preview.partner = Some(Character::Kid);
    preview.partner_direction = Some("Parle doucement.".into());
    let mut exchanges = std::collections::BTreeSet::new();
    for take in 0..4 {
        preview.take = take;
        let data = prompt(&preview, DjContext::Fictional).unwrap();
        assert_eq!(data["host_name"], "Solange");
        assert_eq!(data["partner_name"], "Kid");
        assert_eq!(data["partner"], "Parle doucement.");
        assert!(exchanges.insert(data["exchange"].as_str().unwrap().to_owned()));
    }
    preview.partner = None;
    preview.partner_direction = None;
    assert!(
        prompt(&preview, DjContext::Fictional)
            .unwrap()
            .get("exchange")
            .is_none()
    );
}

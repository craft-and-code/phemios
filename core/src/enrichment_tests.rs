use super::*;
#[test]
fn app_keys_apply_to_each_job_without_copying_the_local_principal_or_other_secrets() {
    let keys = json!({"fanart":"fictional-key","acoustid":"another-key","password":"never-send"});
    for _ in 0..2 {
        let mut body = json!({"covers":true,"images":true,"targets":["Signal"]});
        attach_service_keys(
            &mut body,
            &keys,
            &json!({"capabilities":["fetch_service_keys"]}),
        )
        .unwrap();
        assert_eq!(body["service_keys"], json!({"fanarttv":"fictional-key"}));
        assert_eq!(body["targets"], json!(["Signal"]));
        assert!(!body.to_string().contains("never-send"));
    }
}
#[test]
fn unsupported_servers_and_webview_key_injection_fail_before_transmission() {
    let original = json!({"fanart":true});
    let mut body = original.clone();
    assert!(
        attach_service_keys(
            &mut body,
            &json!({"fanart":"secret"}),
            &json!({"capabilities":[]})
        )
        .is_err()
    );
    assert_eq!(body, original);
    assert!(
        attach_service_keys(
            &mut json!({"service_keys": {"fanarttv":"forged"}}),
            &json!({}),
            &json!({})
        )
        .is_err()
    );
    attach_service_keys(&mut body, &json!({}), &json!({})).unwrap();
    assert_eq!(body, original);
    for key in [json!(3), json!(""), json!("unsafe\nkey")] {
        assert!(
            attach_service_keys(
                &mut body,
                &json!({"fanart":key}),
                &json!({"capabilities":["fetch_service_keys"]})
            )
            .is_err()
        );
    }
}

#[test]
fn discogs_credentials_are_attached_only_to_supported_explicit_label_images() {
    let token = "fictional-discogs-personal-token";
    let status = json!({"capabilities":["label_logo_discogs_token_v1"]});
    let original =
        json!({"reference":"label:example", "discogs_fallback":true, "discogs_image":true});
    let mut body = original.clone();
    assert!(attach_discogs_token(&mut body, Some(token), &json!({})).is_err());
    assert_eq!(body, original);
    attach_discogs_token(&mut body, Some(token), &status).unwrap();
    assert_eq!(body["discogs_token"], token);
    for mut other in [
        json!({"reference":"artist:example"}),
        json!({"reference":"label:example","bytes":[1]}),
    ] {
        let before = other.clone();
        attach_discogs_token(&mut other, Some(token), &status).unwrap();
        assert_eq!(other, before);
    }
    for forged in [
        json!({"discogs_token":token}),
        json!({"service_keys":{},"discogs_token":token}),
    ] {
        assert!(attach_service_keys(&mut forged.clone(), &json!({}), &status).is_err());
        assert!(attach_discogs_token(&mut forged.clone(), None, &status).is_err());
    }
    let mut without_token = original.clone();
    attach_discogs_token(&mut without_token, None, &json!({})).unwrap();
    assert_eq!(without_token, original);
}

#[test]
fn the_acoustid_user_key_only_reaches_a_lookup_on_a_compatible_engine() {
    let keys = json!({"acoustid":"fictional-app-key","acoustid_user":"fictional-user-key"});
    let legacy = json!({"capabilities":["fetch_service_keys"]});
    let current = json!({"capabilities":["fetch_service_keys","acoustid_user_key_v1"]});

    for lookup in [json!({"identify":true}), json!({"operation":"analyze"})] {
        let mut body = lookup.clone();
        assert!(attach_service_keys(&mut body, &keys, &legacy).is_err());
        assert_eq!(body, lookup);
        attach_service_keys(&mut body, &keys, &current).unwrap();
        assert!(body["service_keys"].get("acoustid").is_none());
        assert_eq!(body["service_keys"]["acoustid_user"], "fictional-user-key");
    }
    for mut unrelated in [
        json!({"covers":true}),
        json!({"operation":"editions"}),
        json!({"preview":true,"reference":"artist:example"}),
    ] {
        attach_service_keys(&mut unrelated, &keys, &legacy).unwrap();
        assert!(unrelated.get("service_keys").is_none());
    }
}

#[test]
fn a_contribution_carries_the_acoustid_user_key() {
    let keys = json!({"acoustid_user":"fictional-user-key"});
    let status = json!({"capabilities":["fetch_service_keys","acoustid_user_key_v1"]});
    let mut body = json!({"references":["track:example"]});
    attach_service_keys(&mut body, &keys, &status).unwrap();
    assert_eq!(body["service_keys"], keys);
}

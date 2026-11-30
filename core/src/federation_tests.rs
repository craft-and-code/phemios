use super::*;
use serde_json::json;
#[test]
fn colliding_engine_references_stay_distinct_and_roundtrip() {
    let a = qualify("release:signal", Source::Local);
    let b = qualify("release:signal", Source::Server);
    assert_ne!(a, b);
    assert_eq!(
        resolve(&a).unwrap(),
        (Source::Local, "release:signal".into())
    );
    assert!(resolve("release:@phemios/other/signal").is_err());
}
#[test]
fn notes_paths_and_tags_are_never_rewritten() {
    let mut value = json!({"reference":"artist:signal","note":"artist:signal","tags":["artist:signal"],"path":"artist:signal","albums":[{"reference":"release:signal"}]});
    let original = value.clone();
    map(&mut value, Source::Local, true).unwrap();
    assert_eq!(value["note"], original["note"]);
    assert_eq!(value["tags"], original["tags"]);
    assert_eq!(value["path"], original["path"]);
    map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value, original);
}
#[test]
fn cross_library_mutation_is_refused() {
    let mut value =
        json!({"tracks":[qualify("track:a",Source::Local),qualify("track:b",Source::Server)]});
    assert!(map(&mut value, Source::Local, false).is_err());
}

#[test]
fn collection_album_members_keep_their_origin() {
    let mut value = json!({"items":["release:first","release:second"]});
    map(&mut value, Source::Local, true).unwrap();
    assert_eq!(value["items"][0], qualify("release:first", Source::Local));
}

#[test]
fn track_lyrics_selectors_route_to_their_actual_library_and_unwrap_engine_references() {
    let local = qualify("track:signal", Source::Local);
    let mut query = std::collections::BTreeMap::from([("track".into(), local.clone())]);
    assert_eq!(
        request_origin(&mut query, &mut None, Source::Server).unwrap(),
        Source::Local
    );
    assert_eq!(query["track"], "track:signal");
    let mut body = Some(json!({"track":local}));
    assert_eq!(
        request_origin(&mut Default::default(), &mut body, Source::Server).unwrap(),
        Source::Local
    );
    assert_eq!(body.unwrap()["track"], "track:signal");
    let mut mixed = std::collections::BTreeMap::from([
        ("track".into(), qualify("track:signal", Source::Local)),
        ("ref".into(), "release:remote".into()),
    ]);
    assert!(request_origin(&mut mixed, &mut None, Source::Server).is_err());
}

#[test]
fn album_label_lists_retain_their_source_without_changing_display_names() {
    let mut value = json!({"reference":"release:fixture", "labels":["label:studio"], "name":"Studio", "tags":["label:personal"]});
    map(&mut value, Source::Local, true).unwrap();
    assert_eq!(value["labels"][0], qualify("label:studio", Source::Local));
    assert_eq!(value["tags"][0], "label:personal");
    map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value["labels"][0], "label:studio");
}

#[test]
fn all_aede_annotation_kinds_retain_their_local_snapshot_origin_and_literal_values() {
    for source in [Source::Local, Source::Server] {
        for kind in [
            "artist",
            "release",
            "track",
            "recording",
            "work",
            "release_group",
            "label",
            "genre",
        ] {
            let reference = format!("{kind}:fixture");
            let mut value = json!({"items":[{"reference":reference,"loved":true,"rating":4,"note":"genre:literal note","tags":["release_group:literal tag"]}]});
            let original = value.clone();
            map(&mut value, source, true).unwrap();
            let qualified = format!("{kind}:@phemios/{}/fixture", source.name());
            assert_eq!(value["items"][0]["reference"], qualified);
            assert_eq!(value["items"][0]["note"], original["items"][0]["note"]);
            assert_eq!(value["items"][0]["tags"], original["items"][0]["tags"]);
            assert_eq!(resolve(&qualified).unwrap(), (source, reference));
            map(&mut value, source, false).unwrap();
            assert_eq!(value, original);
        }
    }
}

#[test]
fn genre_and_release_group_annotation_requests_preserve_owner_and_refuse_mixed_origins() {
    for kind in ["genre", "release_group"] {
        let reference = format!("{kind}:@phemios/local/fixture");
        let mut query = std::collections::BTreeMap::from([("ref".into(), reference.clone())]);
        assert_eq!(
            request_origin(&mut query, &mut None, Source::Server).unwrap(),
            Source::Local
        );
        assert_eq!(query["ref"], format!("{kind}:fixture"));
        let mut mixed = json!({"items":[reference,format!("{kind}:@phemios/server/fixture")]});
        assert!(map(&mut mixed, Source::Local, false).is_err());
    }
}

#[test]
fn namespace_markers_inside_engine_keys_remain_literal_in_legacy_and_qualified_selectors() {
    let legacy = "track:/music/artist:@phemios/local/unrelated/fixture.flac";
    assert_eq!(resolve(legacy).unwrap(), (Source::Server, legacy.into()));
    let mut query = std::collections::BTreeMap::from([("ref".into(), legacy.into())]);
    assert_eq!(
        request_origin(&mut query, &mut None, Source::Local).unwrap(),
        Source::Server
    );
    assert_eq!(query["ref"], legacy);
    for source in [Source::Local, Source::Server] {
        let qualified = qualify(legacy, source);
        assert_eq!(resolve(&qualified).unwrap(), (source, legacy.into()));
        let mut value = json!({"reference":qualified});
        map(&mut value, source, false).unwrap();
        assert_eq!(value["reference"], legacy);
    }
}

#[test]
fn manual_collection_edits_unwrap_only_same_source_references() {
    let mut value = json!({"action":"add","revision":"unchanged","references":[qualify("track:one",Source::Local),qualify("release:two",Source::Local)]});
    let source = request_origin(
        &mut Default::default(),
        &mut Some(value.clone()),
        Source::Local,
    )
    .unwrap();
    assert_eq!(source, Source::Local);
    map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value["references"], json!(["track:one", "release:two"]));
    assert_eq!(value["revision"], "unchanged");
    let mut mixed = json!({"references":[qualify("track:one",Source::Local),qualify("release:two",Source::Server)]});
    assert!(map(&mut mixed, Source::Local, false).is_err());
}

#[test]
fn home_statistics_reuse_recursive_identity_mapping_and_keep_external_keys() {
    let mut value = json!({
        "top_albums":[{"reference":"release:album"}],
        "top_tracks":[{"reference":"track:song"}],
        "top_artists":[{"reference":"artist:performer"}],
        "top_genres":[{"reference":"genre:style"}],
        "completed_albums":[{"reference":"release:done"}],
        "last_album":{"reference":"release:last"},
        "external":{"client_declared":true,"radios":[{"key":"station-uuid","title":"track:literal-label"}],"podcasts":[{"key":"0123456789abcdef"}]}
    });
    let original = value.clone();
    map(&mut value, Source::Local, true).unwrap();
    for (field, raw) in [
        ("top_albums", "release:album"),
        ("top_tracks", "track:song"),
        ("top_artists", "artist:performer"),
        ("top_genres", "genre:style"),
        ("completed_albums", "release:done"),
    ] {
        assert_eq!(value[field][0]["reference"], qualify(raw, Source::Local));
    }
    assert_eq!(
        value["last_album"]["reference"],
        qualify("release:last", Source::Local)
    );
    assert_eq!(value["external"], original["external"]);
    map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value, original);
}

#[test]
fn m3u_artwork_qualifies_only_album_identities_and_preserves_file_paths() {
    let mut value = json!({"items":[{"id":"m3u-file-example","path":"/music/mix.m3u",
        "artwork":{"albums":["release:one","release:two"],"album_count":2}}]});
    let original = value.clone();
    map(&mut value, Source::Local, true).unwrap();
    assert_eq!(
        value["items"][0]["artwork"]["albums"][0],
        qualify("release:one", Source::Local)
    );
    assert_eq!(
        value["items"][0]["artwork"]["albums"][1],
        qualify("release:two", Source::Local)
    );
    assert_eq!(value["items"][0]["path"], original["items"][0]["path"]);
    map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value, original);
}

#[test]
fn credited_track_selectors_unwrap_both_entities_and_refuse_mixed_sources() {
    for source in [Source::Local, Source::Server] {
        let mut query = std::collections::BTreeMap::from([
            ("ref".into(), qualify("release:fixture", source)),
            ("artist".into(), qualify("artist:guest", source)),
        ]);
        assert_eq!(
            request_origin(&mut query, &mut None, Source::Server).unwrap(),
            source
        );
        assert_eq!(query["ref"], "release:fixture");
        assert_eq!(query["artist"], "artist:guest");
    }
    let mut mixed = std::collections::BTreeMap::from([
        ("ref".into(), qualify("release:fixture", Source::Local)),
        ("artist".into(), qualify("artist:guest", Source::Server)),
    ]);
    assert!(request_origin(&mut mixed, &mut None, Source::Local).is_err());
    let mut name = std::collections::BTreeMap::from([("artist".into(), "Literal name".into())]);
    assert_eq!(
        request_origin(&mut name, &mut None, Source::Local).unwrap(),
        Source::Local
    );
    assert_eq!(name["artist"], "Literal name");
}

#[test]
fn enriched_credit_links_retain_catalogue_ownership_without_rewriting_source_facts() {
    let mut value = json!({"reference":"track:example", "external_credits":[
        {"reference":"artist:player", "artist_mbid":"22222222-2222-4222-8222-222222222222", "name":"artist:literal", "role":"instrument", "attributes":[{"name":"keyboard","credited_as":"artist:literal"}], "work":{"mbid":"44444444-4444-4444-8444-444444444444","title":"work:literal"}},
        {"reference":null,"name":"External player","artist_mbid":"33333333-3333-4333-8333-333333333333"}
    ]});
    let original = value.clone();
    map(&mut value, Source::Local, true).unwrap();
    assert_eq!(
        value["external_credits"][0]["reference"],
        qualify("artist:player", Source::Local)
    );
    assert_eq!(
        value["external_credits"][0]["artist_mbid"],
        original["external_credits"][0]["artist_mbid"]
    );
    assert_eq!(
        value["external_credits"][0]["attributes"],
        original["external_credits"][0]["attributes"]
    );
    assert_eq!(
        value["external_credits"][0]["work"],
        original["external_credits"][0]["work"]
    );
    assert_eq!(value["external_credits"][0]["name"], "artist:literal");
    assert!(value["external_credits"][1]["reference"].is_null());
    map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value, original);
}

#[test]
fn local_album_keeps_its_release_group_link_on_the_local_engine() {
    let mut detail = json!({
        "reference": "release:album",
        "release_group": "release_group:group",
        "edition": { "release_group_mbid": "33333333-3333-4333-8333-333333333333" },
    });
    map(&mut detail, Source::Local, true).unwrap();
    assert_eq!(
        detail["release_group"],
        qualify("release_group:group", Source::Local)
    );
    assert_eq!(
        detail["edition"]["release_group_mbid"],
        "33333333-3333-4333-8333-333333333333"
    );
}

#[test]
fn visual_browse_rules_keep_engine_references_for_local_compilation() {
    let document = json!({"version":1,"root":{"kind":"browse","filters":{
        "view":"label","label":"label:example","mode":"none","years":[0,9999],
        "alphabet":[0,26],"includeUnknownYear":true,"query":""
    }}});
    let mut request = Some(json!({"document":document.clone()}));
    let origin = request_origin(&mut Default::default(), &mut request, Source::Local).unwrap();
    assert_eq!(origin, Source::Local);
    assert_eq!(request.unwrap()["document"], document);

    let mut projection = json!({"document":document.clone()});
    map(&mut projection, Source::Local, true).unwrap();
    assert_eq!(projection["document"], document);
}

#[test]
fn recovery_references_keep_their_source_without_rewriting_provider_facts() {
    let original =
        json!({"from":"track:old", "to":"track:new", "claim":{"from":"not-an-identity"}});
    let mut value = original.clone();
    recovery_map(&mut value, Source::Local, true).unwrap();
    assert_eq!(value["from"], qualify("track:old", Source::Local));
    assert_eq!(value["claim"]["from"], "not-an-identity");
    recovery_map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value, original);
    let mut query =
        std::collections::BTreeMap::from([("from".into(), qualify("track:old", Source::Local))]);
    recovery_query(&mut query, Source::Local).unwrap();
    assert_eq!(query["from"], "track:old");
    let mut mixed =
        json!({"from":qualify("track:old",Source::Local),"to":qualify("track:new",Source::Server)});
    assert!(recovery_map(&mut mixed, Source::Local, false).is_err());
    let mut history = json!({"items":[{"from":"release:old","to":"release:new"}]});
    recovery_map(&mut history, Source::Server, true).unwrap();
    assert_eq!(
        history["items"][0]["to"],
        qualify("release:new", Source::Server)
    );
}

#[test]
fn preferred_edition_choices_keep_their_source_and_reject_cross_library_writes() {
    let raw = json!({"reference":"release:a","preferred":"release:b","items":[{"reference":"release:a"},{"reference":"release:b"}]});
    let mut value = raw.clone();
    map(&mut value, Source::Local, true).unwrap();
    assert_eq!(value["preferred"], qualify("release:b", Source::Local));
    map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value, raw);
    let mut wrong = json!({"preferred":qualify("release:b",Source::Server)});
    assert!(map(&mut wrong, Source::Local, false).is_err());
}

#[test]
fn export_omissions_keep_the_same_origin_as_retained_tracks() {
    for source in [Source::Local, Source::Server] {
        let mut response = json!({"items":[{"reference":"track:kept"}],"omitted_references":["track:hidden"],"path":"track:literal"});
        let original = response.clone();
        map(&mut response, source, true).unwrap();
        assert_eq!(
            response["items"][0]["reference"],
            qualify("track:kept", source)
        );
        assert_eq!(
            response["omitted_references"][0],
            qualify("track:hidden", source)
        );
        assert_eq!(response["path"], "track:literal");
        map(&mut response, source, false).unwrap();
        assert_eq!(response, original);
    }
    let mut foreign = json!({"omitted_references":[qualify("track:hidden",Source::Server)]});
    assert!(map(&mut foreign, Source::Local, false).is_err());
}

#[test]
fn analysis_archival_selector_is_bound_to_the_same_library_as_the_request() {
    for source in [Source::Local, Source::Server] {
        let mut value =
            json!({"archive_for": qualify("release:album", source), "report":"raw report"});
        map(&mut value, source, false).unwrap();
        assert_eq!(value["archive_for"], "release:album");
        assert_eq!(value["report"], "raw report");
        let foreign = if source == Source::Local {
            Source::Server
        } else {
            Source::Local
        };
        let mut value = json!({"archive_for": qualify("release:album", foreign)});
        assert!(map(&mut value, source, false).is_err());
    }
}

#[test]
fn collection_radio_references_retain_their_source_without_rewriting_station_snapshots() {
    for source in [Source::Local, Source::Server] {
        let raw = "radio:12345678-1234-4234-8234-123456789abc";
        let mut value = json!({"items":[{"reference":raw,"radio":{"uuid":"12345678-1234-4234-8234-123456789abc","name":"Example Radio"}}]});
        let original = value.clone();
        map(&mut value, source, true).unwrap();
        assert_eq!(value["items"][0]["reference"], qualify(raw, source));
        assert_eq!(value["items"][0]["radio"], original["items"][0]["radio"]);
        map(&mut value, source, false).unwrap();
        assert_eq!(value, original);
    }
}

#[test]
fn edition_comparison_requires_one_source_for_both_editions() {
    let mut query = std::collections::BTreeMap::from([
        ("ref".into(), qualify("release:first", Source::Local)),
        ("edition".into(), qualify("release:second", Source::Server)),
    ]);
    assert!(request_origin(&mut query, &mut None, Source::Server).is_err());
    let mut query = std::collections::BTreeMap::from([
        ("ref".into(), qualify("release:first", Source::Local)),
        ("edition".into(), qualify("release:second", Source::Local)),
    ]);
    assert_eq!(
        request_origin(&mut query, &mut None, Source::Server).unwrap(),
        Source::Local
    );
    assert_eq!(query["ref"], "release:first");
    assert_eq!(query["edition"], "release:second");
}

#[test]
fn credit_audit_artist_links_keep_their_source() {
    let mut value = json!({"items":[{"reference":"release:album","artist":"Example","artist_reference":"artist:example"}]});
    map(&mut value, Source::Local, true).unwrap();
    assert_eq!(
        value["items"][0]["artist_reference"],
        "artist:@phemios/local/example"
    );
    assert_eq!(value["items"][0]["artist"], "Example");
}

#[test]
fn album_navigation_artist_retains_its_origin_for_video_only_selections() {
    for source in [Source::Local, Source::Server] {
        let mut value = json!({"kind":"release","reference":"release:ep","album_artist":"artist:portishead","tracks":["track:excluded"],"title":"EP"});
        let original = value.clone();
        map(&mut value, source, true).unwrap();
        assert_eq!(value["album_artist"], qualify("artist:portishead", source));
        assert_eq!(value["title"], "EP");
        map(&mut value, source, false).unwrap();
        assert_eq!(value, original);
    }
    let mut foreign = json!({"album_artist":qualify("artist:p", Source::Server)});
    assert!(map(&mut foreign, Source::Local, false).is_err());
}

#[test]
fn physical_observations_remain_literal_while_the_digital_link_is_qualified() {
    let original = serde_json::json!({"item":{"artist":"artist:literal","label":"label:literal","condition":{},"wear":{},"digital_reference":"release:abc","details":{"reference":"artist:literal"}}});
    let mut value = original.clone();
    map(&mut value, Source::Local, true).unwrap();
    assert_eq!(
        value["item"]["digital_reference"],
        "release:@phemios/local/abc"
    );
    assert_eq!(value["item"]["artist"], "artist:literal");
    assert_eq!(value["item"]["label"], "label:literal");
    assert_eq!(value["item"]["details"]["reference"], "artist:literal");
    map(&mut value, Source::Local, false).unwrap();
    assert_eq!(value, original);
    assert!(map(&mut serde_json::json!({"item":{"condition":{},"wear":{},"digital_reference":"release:@phemios/server/abc"}}),Source::Local,false).is_err());
}

#[test]
fn file_tag_documents_roundtrip_exact_identities_without_rewriting_original_or_proposed_text() {
    for source in [Source::Local, Source::Server] {
        let fields = json!({"artist":["artist:literal"],"album_artist":["artist:@phemios/local/literal"],"track":["track:literal"],"extra:ISRC":["release:literal"]});
        let original = json!({"items":[{"reference":"track:one", "cover_reference":"release:album", "snapshot":{"revision":"a".repeat(64), "format":"VorbisComments", "fields":fields}}], "errors":[{"reference":"track:two", "message":"track:literal"}]});
        let mut reply = original.clone();
        file_tags_map(&mut reply, source, true).unwrap();
        assert_eq!(reply["items"][0]["reference"], qualify("track:one", source));
        assert_eq!(
            reply["items"][0]["cover_reference"],
            qualify("release:album", source)
        );
        assert_eq!(reply["items"][0]["snapshot"]["fields"], fields);
        assert_eq!(reply["errors"][0]["message"], "track:literal");
        file_tags_map(&mut reply, source, false).unwrap();
        assert_eq!(reply, original);
        let mut write = json!({"confirmed":true,"changes":[{"reference":qualify("track:one", source), "revision":"a".repeat(64),"fields":fields}], "approval_password":"track:literal"});
        file_tags_map(&mut write, source, false).unwrap();
        assert_eq!(write["changes"][0]["reference"], "track:one");
        assert_eq!(write["changes"][0]["fields"], fields);
        assert_eq!(write["approval_password"], "track:literal");
        let mut proposals = json!({"items":[{"track":1,"disc":1,"fields":fields}]});
        let expected = proposals.clone();
        file_tags_map(&mut proposals, source, true).unwrap();
        assert_eq!(proposals, expected);
    }
}
#[test]
fn file_tag_read_and_write_refuse_foreign_source_identities() {
    for (source, foreign) in [
        (Source::Local, Source::Server),
        (Source::Server, Source::Local),
    ] {
        for mut body in [
            json!({"references":[qualify("track:one", source),qualify("track:two", foreign)]}),
            json!({"changes":[{"reference":qualify("track:two",foreign),"fields":{"album":["Proposed"]}}]}),
        ] {
            assert!(file_tags_map(&mut body, source, false).is_err());
        }
        let mut body = Some(json!({"references":[qualify("track:one",source)]}));
        assert_eq!(
            request_origin(&mut Default::default(), &mut None, source).unwrap(),
            source
        );
        file_tags_map(body.as_mut().unwrap(), source, false).unwrap();
        assert_eq!(body.unwrap()["references"], json!(["track:one"]));
    }
}

#[test]
fn album_video_tag_references_keep_source_and_their_literal_release_key() {
    let raw = "video:release:/fixture/edition#0123456789abcdef";
    for source in [Source::Local, Source::Server] {
        let qualified = qualify(raw, source);
        assert_eq!(resolve(&qualified).unwrap(), (source, raw.into()));
        let mut document = json!({"references":[qualified]});
        file_tags_map(&mut document, source, false).unwrap();
        assert_eq!(document["references"][0], raw);
        let mut reply = json!({"items":[{"reference":raw,"album":{"reference":"release:/fixture/edition","artist":"artist:fixture","title":"track:literal"},"snapshot":{"fields":{"artist":["artist:literal"]}}}]});
        file_tags_map(&mut reply, source, true).unwrap();
        assert_eq!(
            reply["items"][0]["album"]["reference"],
            qualify("release:/fixture/edition", source)
        );
        assert_eq!(reply["items"][0]["album"]["title"], "track:literal");
        assert_eq!(
            reply["items"][0]["snapshot"]["fields"]["artist"][0],
            "artist:literal"
        );
    }
}

#[test]
fn acoustic_requests_and_results_map_only_their_file_identity() {
    let mut request = json!({"operation":"analyze","reference":"track:@phemios/local/one"});
    file_tags_map(&mut request, Source::Local, false).unwrap();
    assert_eq!(request["reference"], "track:one");
    let mut reply = json!({"identification":{"reference":"track:one","matches":[{"id":"recording-id","title":"track:literal title"}]}});
    file_tags_map(&mut reply, Source::Local, true).unwrap();
    assert_eq!(
        reply["identification"]["reference"],
        "track:@phemios/local/one"
    );
    assert_eq!(
        reply["identification"]["matches"][0]["title"],
        "track:literal title"
    );
    let mut foreign = json!({"operation":"analyze","reference":"track:@phemios/server/one"});
    assert!(file_tags_map(&mut foreign, Source::Local, false).is_err());
}

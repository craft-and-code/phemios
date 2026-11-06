use super::*;
fn row() -> Value {
    json!({"id":"123","name":"A show","artistName":"An author","kind":"podcasts","url":"https://podcasts.apple.com/fr/podcast/a-show/id123","artworkUrl100":"https://images.example.org/show.png"})
}
#[test]
fn discovery_uses_fixed_endpoints_encoded_queries_and_exact_show_links() {
    assert_eq!(
        address("FR", "").unwrap().2,
        "https://rss.marketingtools.apple.com/api/v2/fr/podcasts/top/100/podcasts.json"
    );
    let url = Url::parse(&address("gb", " one & two ").unwrap().2).unwrap();
    assert_eq!(url.host_str(), Some("itunes.apple.com"));
    assert_eq!(
        url.query_pairs().find(|(key, _)| key == "term").unwrap().1,
        "one & two"
    );
    for (country, term) in [("../fr", ""), ("fr", "a\nb"), ("fr", &"a".repeat(121))] {
        assert!(address(country, term).is_err());
    }
    let mut wrong = row();
    wrong["url"] = json!("https://podcasts.apple.com/fr/podcast/id999");
    assert!(show(&wrong, true).is_none());
    wrong["url"] = json!("https://user:pass@podcasts.apple.com/fr/podcast/id123");
    assert!(show(&wrong, true).is_none());
}
#[test]
fn charts_and_search_share_bounded_cards_and_missing_artwork_remains_unknown() {
    let chart = row();
    let search = json!({"kind":"podcast","collectionId":123,"collectionName":"A show","artistName":"An author","collectionViewUrl":chart["url"],"artworkUrl600":chart["artworkUrl100"],"feedUrl":"http://127.0.0.1/never-fetched"});
    assert_eq!(show(&search, false), show(&chart, true));
    let mut no_image = chart.clone();
    no_image["artworkUrl100"] = json!("http://127.0.0.1/image");
    assert!(show(&no_image, true).unwrap()["artwork"].is_null());
    let bytes =
        serde_json::to_vec(&json!({"feed":{"results":[chart.clone(),chart,{},no_image]}})).unwrap();
    let data = parse(&bytes, "fr", "").unwrap();
    assert_eq!(data["items"].as_array().unwrap().len(), 1);
    assert_eq!(data["skipped"], 3);
    assert!(parse(b"{}", "fr", "").is_err());
}
#[test]
fn a_cached_directory_read_does_not_require_network_or_bypass_the_rate_bound() {
    let mut client = FeedClient::default();
    let value = json!({"country":"fr","term":"","items":[],"skipped":0});
    client.directory.entry = Some(("fr".into(), "".into(), Instant::now(), value.clone()));
    client.directory.attempted = Some(Instant::now());
    assert_eq!(client.directory("fr", "", false).unwrap(), value);
    assert!(
        client
            .directory("fr", "", true)
            .unwrap_err()
            .contains("Patientez")
    );
    assert!(
        client
            .directory("fr", "other", false)
            .unwrap_err()
            .contains("Patientez")
    );
}

#[test]
fn expanded_discovery_keeps_one_hundred_chart_entries_and_two_hundred_search_entries() {
    let chart = (1..=200)
        .map(|id| {
            let mut r = row();
            r["id"] = json!(id.to_string());
            r["url"] = json!(format!("https://podcasts.apple.com/fr/podcast/show/id{id}"));
            r
        })
        .collect::<Vec<_>>();
    let data = parse(
        &serde_json::to_vec(&json!({"feed":{"results":chart}})).unwrap(),
        "fr",
        "",
    )
    .unwrap();
    assert_eq!(data["items"].as_array().unwrap().len(), 100);
    assert_eq!(data["skipped"], 100);
    let results=(1..=200).map(|id|json!({"kind":"podcast","collectionId":id,"collectionName":"Fictional show","collectionViewUrl":format!("https://podcasts.apple.com/fr/podcast/show/id{id}")})).collect::<Vec<_>>();
    let data = parse(
        &serde_json::to_vec(&json!({"results":results})).unwrap(),
        "fr",
        "show",
    )
    .unwrap();
    assert_eq!(data["items"].as_array().unwrap().len(), 200);
    assert_eq!(data["skipped"], 0);
}

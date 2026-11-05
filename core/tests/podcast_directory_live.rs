//! Opt-in provider smoke test; ordinary source checks never request the public directory.
#[test]
#[ignore = "Requires explicit access to the public Apple Podcasts catalogue"]
fn public_apple_charts_and_search_supply_admitted_cards() {
    for term in ["", "science"] {
        let mut client = phemios_core::podcast::FeedClient::default();
        let result = client.directory("fr", term, false).unwrap();
        let items = result["items"].as_array().unwrap();
        assert!(!items.is_empty());
        assert!(items.len() <= 50);
        assert!(items.iter().all(|item| {
            item["url"]
                .as_str()
                .unwrap()
                .starts_with("https://podcasts.apple.com/")
        }));
        assert!(items.iter().any(|item| item["artwork"].as_str().is_some()));
        assert_eq!(client.directory("fr", term, false).unwrap(), result);
    }
}

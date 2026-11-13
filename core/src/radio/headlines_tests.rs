use super::*;

#[test]
fn fixes_the_feed_authority_and_validates_edition_arguments() {
    let url = feed_url("FR", "fr", None).unwrap();
    assert_eq!(
        url.as_str(),
        "https://news.google.com/rss?hl=fr&gl=FR&ceid=FR%3Afr"
    );
    assert!(feed_url("fr", "fr", None).is_err());
    assert!(feed_url("FR", "fr&gl=US", None).is_err());
    assert!(feed_url("US", "//example.org", None).is_err());
    assert!(feed_url("CA", "en", None).is_ok());
}

#[test]
fn admits_one_canonical_locale_but_never_redirects_to_another_origin_or_edition() {
    let address = feed_url("GB", "en", None).unwrap();
    let canonical = edition_redirect(&address, "/rss?hl=en-GB&gl=GB&ceid=GB:en", "GB")
        .unwrap()
        .unwrap();
    assert_eq!(
        canonical.as_str(),
        "https://news.google.com/rss?hl=en-GB&gl=GB&ceid=GB:en"
    );
    assert!(
        edition_redirect(&address, "/rss?hl=en-US&gl=US&ceid=US:en", "GB")
            .unwrap()
            .is_none()
    );
    for location in [
        "https://example.org/rss?hl=en-GB&gl=GB&ceid=GB:en",
        "http://news.google.com/rss?hl=en-GB&gl=GB&ceid=GB:en",
        "/other?hl=en-GB&gl=GB&ceid=GB:en",
        "/rss?hl=en-GB&gl=GB&gl=US&ceid=GB:en",
        "/rss?hl=en-GB&gl=GB&ceid=GB:en&extra=1",
        "/rss?hl=en-GB&gl=GB&ceid=US:en",
    ] {
        assert!(
            edition_redirect(&address, location, "GB").is_err(),
            "{location}"
        );
    }
}

#[test]
fn search_keeps_the_fixed_feed_authority_and_encodes_the_bounded_query() {
    let query = "\"Côte d’Ivoire\" when:7d&gl=CI";
    let url = feed_url("US", "en", Some(query)).unwrap();
    assert_eq!(
        url.origin().ascii_serialization(),
        "https://news.google.com"
    );
    assert_eq!(url.path(), "/rss/search");
    assert_eq!(
        url.query_pairs().into_owned().collect::<Vec<_>>(),
        [
            ("q", query),
            ("hl", "en-US"),
            ("gl", "US"),
            ("ceid", "US:en")
        ]
        .map(|(key, value)| (key.to_owned(), value.to_owned()))
    );
    assert!(feed_url("CA", "en", Some(query)).is_err());
    assert!(feed_url("FR", "fr", Some(" \n")).is_err());
    assert!(feed_url("FR", "fr", Some(&"é".repeat(121))).is_err());
}

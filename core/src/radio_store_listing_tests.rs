use super::*;
#[test]
fn prefers_the_requested_album_or_the_first_exact_itunes_match() {
    let row = json!({"kind":"song","artistName":"Example","trackName":"One","collectionName":"First","artworkUrl100":"https://is1.mzstatic.com/a.jpg","trackViewUrl":"https://music.apple.com/fr/album/one/1?i=2"});
    let mut second = row.clone();
    second["collectionName"] = json!("Second");
    second["artworkUrl100"] = json!("https://is1.mzstatic.com/b.jpg");
    let data = json!({"results":[row,second]});
    assert_eq!(
        listing(&data, "example", "one", "").unwrap()["artwork"],
        "https://is1.mzstatic.com/a.jpg"
    );
    assert_eq!(
        listing(&data, "example", "one", "second").unwrap()["artwork"],
        "https://is1.mzstatic.com/b.jpg"
    );
    assert!(listing(&data, "example", "one", "other").is_none());
    assert!(listing(&data, "example", "two", "first").is_none());
    assert!(listing(&data, "example", "one", "first").is_some());
}

#[test]
fn artist_fallback_requires_one_exact_artist_and_identified_deezer_artwork() {
    let row = json!({"id":42,"name":"Example","picture_xl":"https://cdn-images.dzcdn.net/images/artist/example/1000x1000.jpg","link":"https://www.deezer.com/artist/42"});
    let data = json!({"data":[row.clone()]});
    let found = artist_listing(&data, "example").unwrap();
    assert_eq!(found["kind"], "artist");
    assert_eq!(found["url"], row["link"]);
    assert!(artist_listing(&data, "different").is_none());
    assert!(artist_listing(&json!({"data":[row.clone(),row.clone()]}), "example").is_none());
    for url in [
        "https://other.example/photo.jpg",
        "http://cdn-images.dzcdn.net/photo.jpg",
        "https://user@cdn-images.dzcdn.net/photo.jpg",
    ] {
        let mut wrong = row.clone();
        wrong["picture_xl"] = json!(url);
        assert!(artist_listing(&json!({"data":[wrong]}), "example").is_none());
    }
}

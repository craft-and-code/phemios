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

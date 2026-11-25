use super::*;
#[test]
fn image_hosts_and_paths_never_admit_arbitrary_or_local_urls() {
    for url in [
        "https://example.org/a.jpg",
        "http://127.0.0.1/a.jpg",
        "https://upload.wikimedia.org@127.0.0.1/a.jpg",
        "https://assets.fanart.tv/private/a.jpg",
        "https://upload.wikimedia.org/wikipedia/commons/a.jpg?key=secret",
        "https://upload.wikimedia.org:444/wikipedia/commons/a.jpg",
    ] {
        assert!(image_url(url).is_none(), "{url}");
    }
    assert_eq!(
        image_url("http://assets.fanart.tv/fanart/music/a.jpg").as_deref(),
        Some("https://assets.fanart.tv/fanart/music/a.jpg")
    );
}
#[test]
fn fanart_requires_the_exact_musicbrainz_identity_and_keeps_only_photo_families() {
    let id = "11111111-1111-4111-8111-111111111111";
    let value = json!({"mbid":id,"artistbackground":[{"url":"https://assets.fanart.tv/fanart/music/bg.jpg","likes":"2"}],"artistthumb":[{"url":"https://assets.fanart.tv/fanart/music/portrait.jpg","likes":"3"}],"hdmusiclogo":[{"url":"https://assets.fanart.tv/fanart/music/logo.png"}]});
    let photos = fanart(&value, id).unwrap();
    assert_eq!(photos.len(), 2);
    assert_eq!(photos[0].kind, "background");
    assert_eq!(photos[1].kind, "portrait");
    assert!(fanart(&value, "22222222-2222-4222-8222-222222222222").is_err());
}
#[test]
fn credits_are_plain_text_and_retired_operations_do_no_provider_work() {
    assert_eq!(
        plain("<a href='x'>Photo</a> &amp; auteur"),
        "Photo & auteur"
    );
    assert!(
        Client::default()
            .collect(None, None, None, || Err("retired".into()))
            .is_err()
    );
}

#[test]
#[ignore = "explicit public Wikimedia network probe"]
fn public_wikimedia_photos_keep_their_credits() {
    let value = Client::default()
        .collect(None, Some(("en", "Portishead (band)")), None, || Ok(()))
        .unwrap();
    let photos = value["photos"].as_array().unwrap();
    assert!(!photos.is_empty(), "{value}");
    for photo in photos {
        assert!(
            photo["source"]
                .as_str()
                .unwrap()
                .starts_with("https://commons.wikimedia.org/")
        );
        assert!(!photo["licence"].as_str().unwrap().is_empty());
    }
    println!("Admitted {} attributed Wikimedia photos", photos.len());
    let french = Client::default()
        .collect(None, Some(("fr", "Portishead (groupe)")), None, || Ok(()))
        .unwrap();
    assert!(!french["photos"].as_array().unwrap().is_empty(), "{french}");

    if let Ok(path) = std::env::var("PHEMIOS_ARTIST_PHOTO_EVIDENCE") {
        std::fs::write(path, serde_json::to_vec(&value).unwrap()).unwrap();
    }
}

#[test]
fn wikimedia_thumbnail_host_keeps_only_the_image_path_and_discards_known_tracking() {
    assert_eq!(image_url("https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/File.jpg/1920px-File.jpg?utm_source=commons.wikimedia.org&utm_campaign=imageinfo&utm_content=thumbnail").as_deref(),Some("https://thumb.wikimedia.org/wikipedia/commons/thumb/a/ab/File.jpg/1920px-File.jpg"));
    assert!(
        image_url(
            "https://thumb.wikimedia.org/wikipedia/commons/file.jpg?redirect=http://127.0.0.1"
        )
        .is_none()
    );
}

#[test]
fn commons_gallery_keeps_six_large_credited_images_and_prioritizes_the_lead() {
    let pages: Vec<_> = (0..8).map(|i| json!({"title":format!("File:{i}.jpg"),"imageinfo":[{"width":2400,"height":1600,"thumburl":format!("https://upload.wikimedia.org/wikipedia/commons/{i}.jpg"),"descriptionurl":format!("https://commons.wikimedia.org/wiki/File:{i}.jpg"),"extmetadata":{"Artist":{"value":"<b>Photographer</b>"},"LicenseShortName":{"value":"CC BY 4.0"}}}]})).collect();
    let gallery =
        wikimedia::candidates(&json!({"query":{"pages":pages}}), Some("File:7.jpg")).unwrap();
    assert_eq!(gallery.len(), 6);
    assert!(gallery[0].source.ends_with("7.jpg"));
    assert!(
        gallery
            .iter()
            .all(|image| image.credit == "Photographer" && image.licence == "CC BY 4.0")
    );
}

#[test]
fn large_portrait_orientation_is_admitted_without_requiring_landscape_width() {
    let mut response = json!({"query":{"pages":[{"title":"File:Portrait.jpg","imageinfo":[{"width":800,"height":1800,"thumburl":"https://upload.wikimedia.org/wikipedia/commons/portrait.jpg","descriptionurl":"https://commons.wikimedia.org/wiki/File:Portrait.jpg","extmetadata":{"Artist":{"value":"Photographer"},"LicenseShortName":{"value":"CC BY-SA 4.0"}}}]}]}});
    let mut logo = response["query"]["pages"][0].clone();
    logo["title"] = "File:Logo.svg".into();
    response["query"]["pages"]
        .as_array_mut()
        .unwrap()
        .push(logo);
    let photos = wikimedia::candidates(&response, None).unwrap();
    assert_eq!(photos.len(), 1);
    assert_eq!(photos[0].kind, "portrait");
}

use super::*;
use serde_json::json;

#[test]
fn a_collection_page_joins_album_artist_and_cover_resources_in_saved_order() {
    let collection = json!({
        "data":[
            {"id":"25","type":"albums"}, {"id":"18","type":"albums"},
            {"id":"25","type":"albums"}, {"id":"missing","type":"albums"}
        ],
        "links":{"next":"/userCollectionAlbums/456/relationships/items?page%5Bcursor%5D=2%2B1"},
        "included":[
            {"id":"18","type":"albums","attributes":{"title":"Echo"}},
            {"id":"25","type":"albums","attributes":{"title":"Murmures","externalLinks":[
                {"href":"https://tidal.com/browse/album/25"}
            ]},"relationships":{
                "artists":{"data":[{"id":"artist","type":"artists"}]},
                "coverArt":{"data":[{"id":"art","type":"artworks"}]}
            }},
            {"id":"artist","type":"artists","attributes":{"name":"Camille"}},
            {"id":"art","type":"artworks","attributes":{"mediaType":"IMAGE","files":[
                {"href":"https://example.org/wrong.jpg","meta":{"width":320}},
                {"href":"https://resources.tidal.com/160.jpg","meta":{"width":160}},
                {"href":"https://resources.tidal.com/320.jpg","meta":{"width":320}},
                {"href":"https://resources.tidal.com/1280.jpg","meta":{"width":1280}}
            ]}}
        ]
    });
    let page = project(&collection, &page_url(PATH, INCLUDE, None).unwrap(), None).unwrap();
    let result = serde_json::to_value(page).unwrap();
    assert_eq!(result["next"], "2+1");
    assert_eq!(
        result["albums"],
        json!([
            {"id":"25","title":"Murmures","artists":["Camille"],"cover":"https://resources.tidal.com/320.jpg","url":"https://tidal.com/browse/album/25"},
            {"id":"18","title":"Echo","artists":[],"cover":null,"url":null},
            {"id":"missing","title":null,"artists":[],"cover":null,"url":null}
        ])
    );
}

#[test]
fn only_the_cursor_from_a_trusted_collection_link_is_reused() {
    let page = page_url(PATH, INCLUDE, Some("opaque&x=1")).unwrap();
    assert_eq!(next_cursor(&json!(null), &page, None).unwrap(), None);
    assert_eq!(page.origin().ascii_serialization(), ORIGIN);
    assert_eq!(page.path(), PATH);
    let query: HashMap<_, _> = page.query_pairs().collect();
    assert_eq!(query["page[cursor]"], "opaque&x=1");
    assert_eq!(query["include"], INCLUDE);
    for value in [
        "https://example.com/v2/userCollectionAlbums/me/relationships/items?page[cursor]=d",
        "/v2/users/me?page[cursor]=d",
        "?page[cursor]=old",
        "?page[cursor]=d&page[cursor]=e",
        "?page[cursor]=",
        "https://alice@openapi.tidal.com/v2/userCollectionAlbums/me/relationships/items?page[cursor]=d",
    ] {
        assert!(
            next_cursor(&json!(value), &page, Some("old")).is_err(),
            "{value}"
        );
    }
}

#[test]
fn paged_reads_send_the_bearer_only_to_the_provider_api_and_sanitize_refusals() {
    use std::io::{BufRead, BufReader, Write};
    use std::net::TcpListener;
    let session = CollectionSession::from_grant(
        "fixture".into(),
        &json!({"access_token":"fixture-token","refresh_token":"fixture-refresh","expires_in":3600}),
        None,
    ).unwrap();
    for (status, body) in [
        (
            "200 OK",
            r#"{"data":[],"links":{"self":"/userCollectionAlbums/me/relationships/items"}}"#,
        ),
        ("401 Unauthorized", r#"{"error":"private fixture"}"#),
        ("403 Forbidden", r#"{"error":"private fixture"}"#),
        ("302 Found", r#"{"error":"private fixture"}"#),
    ] {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();
        let server = std::thread::spawn(move || {
            let mut socket = listener.accept().unwrap().0;
            socket
                .set_read_timeout(Some(std::time::Duration::from_secs(3)))
                .unwrap();
            let mut reader = BufReader::new(&mut socket);
            let mut header = String::new();
            while !header.ends_with("\r\n\r\n") {
                assert_ne!(reader.read_line(&mut header).unwrap(), 0);
            }
            assert!(
                header
                    .to_ascii_lowercase()
                    .contains("authorization: bearer fixture-token\r\n")
            );
            assert!(!header.contains("fixture-refresh"));
            write!(socket,
                "HTTP/1.1 {status}\r\nLocation: http://127.0.0.1:1/wrong\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            ).unwrap();
        });
        let result = session.read_page(
            &token_agent(),
            &Url::parse(&format!("http://{addr}{PATH}")).unwrap(),
            None,
        );
        server.join().unwrap();
        match &status[..3] {
            "200" => assert!(result.unwrap().unwrap().albums.is_empty()),
            "401" => assert!(result.unwrap().is_none()),
            _ => assert!(!result.err().unwrap().contains("private fixture")),
        }
    }
}

#[test]
fn search_and_private_sections_reuse_the_same_safe_ordered_projection() {
    let path = search_albums_path("opaque/with?%").unwrap();
    assert!(path.starts_with("/v2/searchResults/opaque%2Fwith%3F%25/"));
    assert!(search_albums_path("..").is_err());
    let search = page_url(&path, SEARCH_INCLUDE, None).unwrap();
    assert!(
        next_cursor(
            &json!("/v2/searchResults/another/relationships/albums?page[cursor]=cursor"),
            &search,
            None,
        )
        .is_err()
    );
    let next = json!(format!("{}?page%5Bcursor%5D=page-two", search.path()));
    assert_eq!(
        next_cursor(&next, &search, None).unwrap().as_deref(),
        Some("page-two")
    );

    let playlist = json!({
        "data":[{"type":"playlists","id":"saved"}],
        "included":[{
            "type":"playlists","id":"saved","attributes":{
                "name":"Ma liste","externalLinks":[{"href":"https://tidal.com/browse/playlist/saved"}]
            }
        }]
    });
    let url = page_url(PLAYLISTS, "items.coverArt", None).unwrap();
    let page = project(&playlist, &url, None).unwrap();
    assert_eq!(page.albums[0].title.as_deref(), Some("Ma liste"));
    assert_eq!(
        page.albums[0].url.as_deref(),
        Some("https://tidal.com/browse/playlist/saved")
    );
    assert!(project(&playlist, &search, None).is_err());

    let discovery = json!({
        "data":[{"type":"tracks","id":"1"}, {"type":"videos","id":"1"}],
        "included":[
            {"type":"tracks", "id":"1", "attributes":{"title":"Piste recommandée"},
             "relationships":{"albums":{"data":[{"type":"albums","id":"2"}]}}},
            {"type":"videos", "id":"1", "attributes":{"title":"Vidéo recommandée"}},
            {"type":"albums", "id":"2","relationships":{"coverArt":{"data":[{"type":"artworks","id":"3"}]}}},
            {"type":"artworks","id":"3","attributes":{"mediaType":"IMAGE","files":[
                {"href":"https://resources.tidal.com/image.jpg","meta":{"width":320}}
            ]}}
        ]
    });
    let url = page_url(DISCOVERY, INCLUDE, None).unwrap();
    let page = project(&discovery, &url, None).unwrap();
    assert_eq!(page.albums[0].id, "track:1");
    assert_eq!(page.albums[1].id, "video:1");
    assert_eq!(
        page.albums[0].cover.as_deref(),
        Some("https://resources.tidal.com/image.jpg")
    );
}

use super::window_label;
#[test]
fn only_exact_mtv_window_keys_are_admitted() {
    assert_eq!(
        window_label(&"ab".repeat(16)).unwrap(),
        format!("mtv-{}", "ab".repeat(16))
    );
    for key in [
        "",
        "main",
        "../main",
        "mtv-123",
        "00112233445566778899aabbccddeefg",
        "00112233445566778899aabbccddeeff00",
    ] {
        assert!(window_label(key).is_err());
    }
}

#[test]
fn related_mtv_document_admits_only_its_live_public_page_and_official_video_frames() {
    let document =
        tauri::Url::parse("about:blank#phemios-mtv-00112233445566778899aabbccddeeff").unwrap();
    let page = "http://127.0.0.1:12345/opaque/index.html";
    for url in [
        "about:blank",
        document.as_str(),
        page,
        "https://www.youtube.com/embed/",
        "https://www.youtube.com/embed/M7lc1UVf-VE?enablejsapi=1",
        "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE",
    ] {
        assert!(
            super::navigation_allowed(&tauri::Url::parse(url).unwrap(), &document, Some(page)),
            "{url}"
        );
    }
    for url in [
        "http://127.0.0.1:12345/private",
        "http://127.0.0.1:3422/api/me/v1/preferences",
        "https://www.youtube.com/watch?v=M7lc1UVf-VE",
        "https://www.youtube.com.evil.invalid/embed/M7lc1UVf-VE",
        "https://user@www.youtube.com/embed/M7lc1UVf-VE",
        "https://www.youtube.com:444/embed/M7lc1UVf-VE",
        "https://www.youtube.com/embed/../watch",
        "tauri://localhost",
        "javascript:alert(1)",
    ] {
        assert!(
            !super::navigation_allowed(&tauri::Url::parse(url).unwrap(), &document, Some(page)),
            "{url}"
        );
    }
}

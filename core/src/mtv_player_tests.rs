use super::*;
fn get(page: &Page, path: &str, host: &str) -> String {
    let address = page
        .url()
        .strip_prefix("http://")
        .unwrap()
        .split('/')
        .next()
        .unwrap();
    let mut stream = TcpStream::connect(address).unwrap();
    stream
        .set_read_timeout(Some(Duration::from_secs(3)))
        .unwrap();
    write!(stream, "GET {path} HTTP/1.1\r\nHost: {host}\r\n\r\n").unwrap();
    let mut value = String::new();
    stream.read_to_string(&mut value).unwrap();
    value
}
#[test]
fn public_player_has_a_scoped_loopback_origin_only_and_closes_on_drop() {
    let page = Page::start().unwrap();
    let address = page
        .url()
        .strip_prefix("http://")
        .unwrap()
        .split('/')
        .next()
        .unwrap()
        .to_string();
    let path = page
        .url()
        .strip_prefix(&format!("http://{address}"))
        .unwrap();
    let html = get(&page, path, &address);
    assert!(html.starts_with("HTTP/1.1 200"));
    assert!(html.contains("player.js"));
    assert!(html.contains("Referrer-Policy: strict-origin-when-cross-origin"));
    assert!(get(&page, &format!("{path}player.js"), &address).contains("onYouTubeIframeAPIReady"));
    assert!(get(&page, path, "foreign.example").starts_with("HTTP/1.1 403"));
    assert!(get(&page, "/other/", &address).starts_with("HTTP/1.1 403"));
    assert!(get(&page, &format!("{path}../secret"), &address).starts_with("HTTP/1.1 403"));
    drop(page);
    assert!(TcpStream::connect(address).is_err());
}

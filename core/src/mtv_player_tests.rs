use super::*;
use std::net::SocketAddr;

fn get(address: SocketAddr, path: &str, host: &str) -> String {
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
    let url = page.url().strip_prefix("http://").unwrap();
    let (host, path) = url.split_at(url.find('/').unwrap());
    let address: SocketAddr = host.parse().unwrap();
    assert!(address.ip().is_loopback());

    let html = get(address, path, host);
    assert!(html.starts_with("HTTP/1.1 200"));
    assert!(html.contains("player.js"));
    assert!(html.contains("Referrer-Policy: strict-origin-when-cross-origin"));
    assert!(get(address, &format!("{path}player.js"), host).contains("onYouTubeIframeAPIReady"));
    assert!(get(address, path, "foreign.example").starts_with("HTTP/1.1 403"));
    assert!(get(address, "/other/", host).starts_with("HTTP/1.1 403"));
    assert!(get(address, &format!("{path}../secret"), host).starts_with("HTTP/1.1 403"));

    // Only the page and its listener thread share this flag. The OS can hand
    // the port to another server as soon as the thread exits.
    assert_eq!(Arc::strong_count(&page.stop), 2);
    let stop = Arc::clone(&page.stop);
    drop(page);
    let stop = Arc::try_unwrap(stop).expect("the MTV listener thread must have exited");
    assert!(stop.into_inner(), "dropping the page must signal shutdown");
}

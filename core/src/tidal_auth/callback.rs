use super::{LOOPBACK, PATH};
use std::{
    io::{Read, Write},
    net::TcpStream,
    time::{Duration, Instant},
};

fn callback(request: &[u8], expected_state: &str) -> Option<Result<String, String>> {
    let mut headers = [httparse::EMPTY_HEADER; 32];
    let mut request_head = httparse::Request::new(&mut headers);
    if !request_head.parse(request).ok()?.is_complete() || request_head.method != Some("GET") {
        return None;
    }
    let (path, query) = request_head.path?.split_once('?')?;
    let mut hosts = request_head
        .headers
        .iter()
        .filter(|header| header.name.eq_ignore_ascii_case("host"));
    if path != PATH || hosts.next()?.value != LOOPBACK.as_bytes() || hosts.next().is_some() {
        return None;
    }

    let (mut state, mut code, mut error) = (None, None, None);
    for (key, value) in url::form_urlencoded::parse(query.as_bytes()) {
        let slot = match key.as_ref() {
            "state" => &mut state,
            "code" => &mut code,
            "error" => &mut error,
            _ => continue,
        };
        if slot.replace(value).is_some() {
            return None;
        }
    }
    if state.as_deref() != Some(expected_state) {
        return None;
    }
    match (code, error.as_deref()) {
        (Some(code), None)
            if !code.is_empty()
                && code.len() <= 2048
                && code.bytes().all(|b| b.is_ascii_graphic()) =>
        {
            Some(Ok(code.into_owned()))
        }
        (None, Some(_)) => Some(Err("Autorisation TIDAL refusée ou annulée.".into())),
        _ => None,
    }
}

fn read_head(stream: &mut TcpStream) -> Option<Vec<u8>> {
    let deadline = Instant::now() + Duration::from_secs(1);
    let mut buffer = [0; 8192];
    let mut used = 0;
    while used < buffer.len() {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            return None;
        }
        stream.set_read_timeout(Some(remaining)).ok()?;
        let bytes = stream.read(&mut buffer[used..]).ok()?;
        if bytes == 0 {
            return None;
        }
        used += bytes;
        if buffer[..used]
            .windows(4)
            .any(|window| window == b"\r\n\r\n")
        {
            return Some(buffer[..used].to_vec());
        }
    }
    None
}

pub(super) fn read(mut stream: TcpStream, state: &str) -> Option<Result<String, String>> {
    stream.set_nonblocking(false).ok()?;
    let request = read_head(&mut stream)?;
    let result = callback(&request, state);
    let (status, text) = if result.is_some() {
        (
            "200 OK",
            "Vous pouvez fermer cet onglet et revenir dans Phémios.",
        )
    } else {
        (
            "400 Bad Request",
            "Cette redirection ne correspond pas au test de connexion en cours.",
        )
    };
    // Never render callback parameters or raw provider errors to the browser.
    if stream
        .set_write_timeout(Some(Duration::from_millis(250)))
        .is_ok()
    {
        let _ = write!(
            stream,
            "HTTP/1.1 {status}\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\nConnection: close\r\n\r\n{text}",
            text.len()
        );
    }
    result
}

#[cfg(test)]
#[path = "callback_tests.rs"]
mod tests;

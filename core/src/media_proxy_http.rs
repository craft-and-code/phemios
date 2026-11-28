use super::*;
struct Request {
    method: String,
    target: String,
    range: Option<String>,
}
fn request(socket: &mut TcpStream, shared: &Shared) -> Result<Request, String> {
    socket
        .set_read_timeout(Some(Duration::from_millis(500)))
        .map_err(|_| "Requête invalide.")?;
    socket
        .set_write_timeout(Some(Duration::from_secs(8)))
        .map_err(|_| "Requête invalide.")?;
    let until = Instant::now() + Duration::from_millis(500);
    let mut bytes = Vec::new();
    let mut byte = [0];
    while bytes.len() < 8192 && !bytes.ends_with(b"\r\n\r\n") {
        if Instant::now() >= until || socket.read(&mut byte).map_err(|_| "Requête invalide.")? == 0
        {
            return Err("Requête invalide.".into());
        }
        bytes.push(byte[0]);
    }
    if !bytes.ends_with(b"\r\n\r\n") {
        return Err("Requête invalide.".into());
    }
    let text = std::str::from_utf8(&bytes).map_err(|_| "Requête invalide.")?;
    let mut lines = text.lines();
    let words: Vec<_> = lines.next().unwrap_or("").split_whitespace().collect();
    let fields: Vec<_> = lines.filter_map(|line| line.split_once(':')).collect();
    let hosts: Vec<_> = fields
        .iter()
        .filter(|(key, _)| key.eq_ignore_ascii_case("host"))
        .collect();
    let ranges: Vec<_> = fields
        .iter()
        .filter(|(key, _)| key.eq_ignore_ascii_case("range"))
        .collect();
    if words.len() != 3
        || !matches!(words[0], "GET" | "HEAD" | "OPTIONS")
        || !matches!(words[2], "HTTP/1.0" | "HTTP/1.1")
        || hosts.len() != 1
        || hosts[0].1.trim() != shared.host
        || ranges.len() > 1
        || !words[1].starts_with(&shared.prefix)
    {
        return Err("Requête invalide.".into());
    }
    let range = ranges.first().map(|(_, value)| value.trim().to_string());
    if range.as_ref().is_some_and(|r| {
        r.len() > 100
            || !r.starts_with("bytes=")
            || !r[6..].bytes().all(|b| b.is_ascii_digit() || b == b'-')
    }) {
        return Err("Intervalle invalide.".into());
    }
    Ok(Request {
        method: words[0].into(),
        target: words[1].into(),
        range,
    })
}
fn failure(socket: &mut TcpStream, status: u16) -> std::io::Result<()> {
    write!(
        socket,
        "HTTP/1.1 {status} Unavailable\r\nConnection: close\r\nContent-Length: 0\r\n\r\n"
    )
}
pub(super) fn respond(mut socket: TcpStream, shared: &Shared) -> std::io::Result<()> {
    let Ok(request) = request(&mut socket, shared) else {
        return failure(&mut socket, 403);
    };
    if shared.stop.load(Ordering::Acquire) || (shared.current)().is_err() {
        return failure(&mut socket, 403);
    }
    if request.method == "OPTIONS" {
        return write!(
            socket,
            "HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Headers: Range\r\nContent-Length: 0\r\nConnection: close\r\n\r\n"
        );
    }
    let Some(id) = request
        .target
        .strip_prefix(&shared.prefix)
        .and_then(|v| v.parse::<u64>().ok())
    else {
        return failure(&mut socket, 404);
    };
    let address = shared.resources.lock().ok().and_then(|mut items| {
        let index = items.iter().position(|(key, _)| *key == id)?;
        let address = items[index].1.clone();
        if index > 0
            && let Some(item) = items.remove(index)
        {
            items.push_back(item);
        }
        Some(address)
    });
    let Some(address) = address else {
        return failure(&mut socket, 404);
    };
    let mut query = shared
        .agent
        .get(&address)
        .header(
            "User-Agent",
            concat!("Phemios/", env!("CARGO_PKG_VERSION"), " (media playback)"),
        )
        .header("Accept-Encoding", "identity");
    if let Some(range) = &request.range {
        query = query.header("Range", range);
    }
    let Ok(mut response) = query.call() else {
        return failure(&mut socket, 502);
    };
    if !matches!(response.status().as_u16(), 200 | 206)
        || response
            .headers()
            .get("content-encoding")
            .is_some_and(|v| v != "identity")
    {
        return failure(&mut socket, 502);
    }
    let final_url = response.get_uri().to_string();
    let mime = response
        .headers()
        .get("content-type")
        .and_then(|v| v.to_str().ok())
        .filter(|v| !v.contains(['\r', '\n']))
        .unwrap_or("application/octet-stream")
        .to_string();
    if mime.contains("mpegurl")
        || final_url
            .split('?')
            .next()
            .is_some_and(|v| v.ends_with(".m3u8"))
    {
        let mut bytes = Vec::new();
        let deadline = Instant::now() + Duration::from_secs(8);
        let mut reader = response.body_mut().as_reader();
        let mut block = [0; 16384];
        while bytes.len() <= 2_097_152 {
            if shared.stop.load(Ordering::Acquire)
                || (shared.current)().is_err()
                || Instant::now() >= deadline
            {
                return failure(&mut socket, 502);
            }
            let count = reader.read(&mut block)?;
            if count == 0 {
                break;
            }
            bytes.extend_from_slice(&block[..count]);
        }
        let body = if bytes.len() <= 2_097_152 {
            std::str::from_utf8(&bytes)
                .ok()
                .and_then(|s| playlist::rewrite(s, &final_url, |url| shared.register(url)).ok())
        } else {
            None
        };
        let Some(body) = body else {
            return failure(&mut socket, 502);
        };
        write!(
            socket,
            "HTTP/1.1 200 OK\r\nContent-Type: application/vnd.apple.mpegurl\r\nContent-Length: {}\r\nAccess-Control-Allow-Origin: *\r\nContent-Security-Policy: default-src 'none'; sandbox\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
            body.len()
        )?;
        if request.method != "HEAD" {
            socket.write_all(body.as_bytes())?;
        }
        return Ok(());
    }
    write!(
        socket,
        "HTTP/1.1 {} OK\r\nContent-Type: {mime}\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Expose-Headers: Content-Length, Content-Range, Accept-Ranges\r\nContent-Security-Policy: default-src 'none'; sandbox\r\nX-Content-Type-Options: nosniff\r\nCache-Control: no-store\r\nConnection: close\r\n",
        response.status().as_u16()
    )?;
    for key in ["content-length", "content-range", "accept-ranges"] {
        if let Some(value) = response
            .headers()
            .get(key)
            .and_then(|v| v.to_str().ok())
            .filter(|v| v.len() < 200 && !v.contains(['\r', '\n']))
        {
            write!(socket, "{key}: {value}\r\n")?;
        }
    }
    write!(socket, "\r\n")?;
    if request.method == "HEAD" {
        return Ok(());
    }
    let mut buffer = [0; 16384];
    let mut reader = response.body_mut().as_reader();
    while !shared.stop.load(Ordering::Acquire) && (shared.current)().is_ok() {
        let count = reader.read(&mut buffer)?;
        if count == 0 {
            break;
        }
        socket.write_all(&buffer[..count])?;
    }
    Ok(())
}

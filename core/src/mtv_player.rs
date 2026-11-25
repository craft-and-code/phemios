//! Isolated, public-video-only HTTP origin for the official embedded player.
//! Loopback Referer identifies desktop playback without exposing account data to third-party scripts.
use std::{
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
#[cfg(test)]
#[path = "mtv_player_tests.rs"]
mod tests;
/// One short-lived bootstrap listener; the loaded player subsequently uses only YouTube.
pub struct Page {
    url: String,
    stop: Arc<AtomicBool>,
    worker: Option<thread::JoinHandle<()>>,
}
impl Page {
    /// Bind only loopback, with an unpredictable path and a two-minute bootstrap lifetime.
    pub fn start() -> Result<Self, String> {
        let listener = TcpListener::bind("127.0.0.1:0").map_err(|_| "Lecteur MTV indisponible.")?;
        listener
            .set_nonblocking(true)
            .map_err(|_| "Lecteur MTV indisponible.")?;
        let host = listener
            .local_addr()
            .map_err(|_| "Lecteur MTV indisponible.")?
            .to_string();
        let mut random = [0u8; 24];
        getrandom::fill(&mut random).map_err(|_| "Lecteur MTV indisponible.")?;
        let token = random
            .iter()
            .map(|byte| format!("{byte:02x}"))
            .collect::<String>();
        let prefix = format!("/{token}/");
        let url = format!("http://{host}{prefix}");
        let stop = Arc::new(AtomicBool::new(false));
        let cancelled = stop.clone();
        let worker = thread::Builder::new()
            .name("mtv-player".into())
            .spawn(move || {
                let deadline = Instant::now() + Duration::from_secs(120);
                while !cancelled.load(Ordering::Acquire) && Instant::now() < deadline {
                    match listener.accept() {
                        Ok((mut socket, _)) => {
                            let _ = respond(&mut socket, &host, &prefix);
                        }
                        Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                            thread::sleep(Duration::from_millis(40))
                        }
                        Err(_) => break,
                    }
                }
            })
            .map_err(|_| "Lecteur MTV indisponible.")?;
        Ok(Self {
            url,
            stop,
            worker: Some(worker),
        })
    }
    /// Exact scoped URL; callers must not log the temporary path capability.
    pub fn url(&self) -> &str {
        &self.url
    }
}
impl Drop for Page {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}
fn respond(socket: &mut TcpStream, host: &str, prefix: &str) -> std::io::Result<()> {
    socket.set_nonblocking(false)?;
    socket.set_read_timeout(Some(Duration::from_millis(500)))?;
    socket.set_write_timeout(Some(Duration::from_secs(2)))?;
    let mut request = Vec::new();
    let mut byte = [0];
    let header_deadline = Instant::now() + Duration::from_millis(500);
    while request.len() < 4096 && !request.ends_with(b"\r\n\r\n") {
        if Instant::now() >= header_deadline {
            return Err(std::io::ErrorKind::TimedOut.into());
        }
        if socket.read(&mut byte)? == 0 {
            return Ok(());
        }
        request.push(byte[0]);
    }
    let complete = request.ends_with(b"\r\n\r\n");
    let request = String::from_utf8_lossy(&request);
    let mut lines = request.lines();
    let line = lines.next().unwrap_or_default();
    let parts = line.split_whitespace().collect::<Vec<_>>();
    let hosts = lines
        .filter_map(|line| line.split_once(':'))
        .filter(|(key, _)| key.eq_ignore_ascii_case("host"))
        .map(|(_, value)| value.trim())
        .collect::<Vec<_>>();
    let admitted = complete
        && parts.len() == 3
        && parts[0] == "GET"
        && matches!(parts[2], "HTTP/1.1" | "HTTP/1.0")
        && hosts.len() == 1
        && hosts[0] == host;
    let resource = admitted.then(|| parts[1].strip_prefix(prefix)).flatten();
    let (status, mime, body): (&str, &str, &[u8]) = match resource {
        Some("") => (
            "200 OK",
            "text/html; charset=utf-8",
            include_bytes!("mtv_player/index.html"),
        ),
        Some("player.js") => (
            "200 OK",
            "text/javascript; charset=utf-8",
            include_bytes!("mtv_player/player.js"),
        ),
        Some("player.css") => (
            "200 OK",
            "text/css; charset=utf-8",
            include_bytes!("mtv_player/player.css"),
        ),
        _ => ("403 Forbidden", "text/plain", b"Unavailable"),
    };
    write!(
        socket,
        "HTTP/1.1 {status}\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nConnection: close\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff\r\nReferrer-Policy: strict-origin-when-cross-origin\r\nContent-Security-Policy: default-src 'none'; script-src 'self' https://www.youtube.com; style-src 'self'; frame-src https://www.youtube.com https://www.youtube-nocookie.com; base-uri 'none'; frame-ancestors tauri: http://127.0.0.1:* http://localhost:* http://tauri.localhost https://tauri.localhost\r\n\r\n",
        body.len()
    )?;
    socket.write_all(body)
}

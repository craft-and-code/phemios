//! Ephemeral, bounded HLS delivery for an explicitly shared application window.
use std::{
    io::{ErrorKind, Read, Write},
    net::{Ipv4Addr, SocketAddr, TcpListener, TcpStream},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::Duration,
};
const CORS: &str = "Access-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, HEAD, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type, Accept-Encoding, Range\r\nAccess-Control-Expose-Headers: Content-Length, Content-Type\r\n";
#[path = "presentation_server_delivery.rs"]
mod delivery;
pub use delivery::{DeliveryReport, PresentationDelivery, ResourceGets};
/// Read only an admitted encoded resource, never an arbitrary filesystem path.
pub type Resource = Arc<dyn Fn(&str) -> Option<Vec<u8>> + Send + Sync>;
/// One random-capability listener. Dropping it prevents new reads and joins its accept loop.
pub struct PresentationServer {
    url: String,
    stop: Arc<AtomicBool>,
    delivery: Arc<PresentationDelivery>,
    thread: Option<JoinHandle<()>>,
}
impl PresentationServer {
    /// Bind one chosen local interface. The OS/firewall still owns LAN access.
    pub fn start(bind: Ipv4Addr, resource: Resource) -> Result<Self, String> {
        Self::start_hls(bind, resource, false)
    }

    /// Declare fragmented MP4 media segments with the Apple HLS type for AirPlay.
    pub fn start_airplay(bind: Ipv4Addr, resource: Resource) -> Result<Self, String> {
        Self::start_hls(bind, resource, true)
    }

    fn start_hls(bind: Ipv4Addr, resource: Resource, airplay: bool) -> Result<Self, String> {
        if !(bind.is_private() || bind.is_link_local() || bind.is_loopback()) {
            return Err("A presentation requires a local IPv4 interface".into());
        }
        let listener = TcpListener::bind((bind, 0)).map_err(|e| e.to_string())?;
        let address = listener.local_addr().map_err(|e| e.to_string())?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let mut random = [0; 32];
        getrandom::fill(&mut random).map_err(|e| e.to_string())?;
        let capability: String = random.iter().map(|b| format!("{b:02x}")).collect();
        let url = format!("http://{address}/{capability}/index.m3u8");
        let stop = Arc::new(AtomicBool::new(false));
        let held = stop.clone();
        let delivery = Arc::new(PresentationDelivery::default());
        let reads = delivery.clone();
        let worker = thread::spawn(move || {
            // Eight bounded requests are enough for parallel HLS segment/playlist fetching.
            let mut clients: Vec<JoinHandle<()>> = Vec::new();
            while !held.load(Ordering::Acquire) {
                clients.retain(|worker| !worker.is_finished());
                match listener.accept() {
                    Ok((socket, peer)) if clients.len() < 8 && local_peer(peer) => {
                        let resource = resource.clone();
                        let capability = capability.clone();
                        let stop = held.clone();
                        let delivery = reads.clone();
                        clients.push(thread::spawn(move || {
                            if let Err(error) =
                                respond(socket, &capability, resource, &stop, &delivery, airplay)
                            {
                                delivery.record(|report| {
                                    report.io_errors += 1;
                                    if matches!(
                                        error.kind(),
                                        ErrorKind::BrokenPipe
                                            | ErrorKind::ConnectionAborted
                                            | ErrorKind::ConnectionReset
                                            | ErrorKind::NotConnected
                                    ) {
                                        report.disconnects += 1;
                                    }
                                });
                            }
                        }));
                    }
                    Ok(_) => reads.record(|report| report.rejected += 1),
                    Err(e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(25))
                    }
                    Err(_) => {
                        reads.record(|report| report.io_errors += 1);
                        break;
                    }
                }
            }
            for client in clients {
                let _ = client.join();
            }
        });
        Ok(Self {
            url,
            stop,
            delivery,
            thread: Some(worker),
        })
    }
    /// Observe delivery without retaining private request details.
    pub fn delivery(&self) -> Arc<PresentationDelivery> {
        self.delivery.clone()
    }
    /// Only this unpredictable URL and its admitted relative resources are served.
    pub fn url(&self) -> &str {
        &self.url
    }
}
impl Drop for PresentationServer {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.thread.take() {
            let _ = worker.join();
        }
    }
}
fn local_peer(peer: SocketAddr) -> bool {
    matches!(peer, SocketAddr::V4(peer) if peer.ip().is_private() || peer.ip().is_loopback() || peer.ip().is_link_local())
}
fn admitted<'a>(request: &'a str, capability: &str) -> Option<(&'a str, &'a str)> {
    let mut lines = request.split("\r\n");
    let mut first = lines.next()?.split(' ');
    let method = first.next()?;
    if !matches!(method, "GET" | "HEAD" | "OPTIONS") {
        return None;
    }
    let path = first.next()?;
    if !matches!(first.next()?, "HTTP/1.1" | "HTTP/1.0") || first.next().is_some() {
        return None;
    }
    let name = path
        .strip_prefix('/')?
        .strip_prefix(capability)?
        .strip_prefix('/')?;
    let fragment = name.strip_prefix("audio-").unwrap_or(name);
    let sequence = fragment
        .strip_prefix("segment-")
        .and_then(|v| v.strip_suffix(".m4s"))
        .or_else(|| {
            name.strip_prefix("init-")
                .and_then(|v| v.strip_suffix(".mp4"))
        });
    if !matches!(
        name,
        "index.m3u8" | "stream.m3u8" | "audio.m3u8" | "init.mp4" | "audio-init.mp4"
    ) && !sequence.is_some_and(|n| {
        !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()) && fragment.len() <= 32
    }) {
        return None;
    }
    Some((name, method))
}
fn respond(
    mut socket: TcpStream,
    capability: &str,
    resource: Resource,
    stop: &AtomicBool,
    delivery: &PresentationDelivery,
    airplay: bool,
) -> std::io::Result<()> {
    // Darwin inherits O_NONBLOCK from the listener. Each reader owns a worker and
    // must be able to wait for the TV to drain its receive buffer within the timeout.
    socket.set_nonblocking(false)?;
    socket.set_read_timeout(Some(Duration::from_secs(2)))?;
    socket.set_write_timeout(Some(Duration::from_secs(2)))?;
    let mut request = [0; 4096];
    let mut used = 0;
    let mut complete = false;
    while used < request.len() {
        if stop.load(Ordering::Acquire) {
            return Ok(());
        }
        let n = socket.read(&mut request[used..])?;
        if n == 0 {
            return Ok(());
        }
        used += n;
        if request[..used].windows(4).any(|b| b == b"\r\n\r\n") {
            complete = true;
            break;
        }
    }
    if !complete {
        delivery.record(|report| report.rejected += 1);
        return Ok(());
    }
    if stop.load(Ordering::Acquire) {
        return Ok(());
    }
    let parsed = std::str::from_utf8(&request[..used])
        .ok()
        .and_then(|r| admitted(r, capability).map(|(name, method)| (r, name, method)));
    let Some((request, name, method)) = parsed else {
        delivery.record(|report| report.rejected += 1);
        return socket.write_all(
            b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        );
    };
    delivery.record(|report| match method {
        "GET" => {
            report.resource_mut(name).requested += 1;
            if request
                .split("\r\n")
                .skip(1)
                .take_while(|line| !line.is_empty())
                .any(|line| {
                    line.split_once(':')
                        .is_some_and(|(key, _)| key.eq_ignore_ascii_case("Range"))
                })
            {
                report.range_requests += 1;
            }
        }
        "HEAD" => report.head += 1,
        "OPTIONS" => report.options += 1,
        _ => {}
    });
    if method == "OPTIONS" {
        return write!(
            socket,
            "HTTP/1.1 204 No Content\r\nContent-Length: 0\r\n{CORS}Connection: close\r\n\r\n"
        );
    }
    let Some(bytes) = resource(name).filter(|b| b.len() <= 8 * 1024 * 1024) else {
        delivery.record(|report| report.missing += 1);
        return socket.write_all(
            b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        );
    };
    let fragment = name.ends_with(".m4s");
    if method == "GET" && fragment {
        delivery.record(|r| r.max_fragment_bytes = r.max_fragment_bytes.max(bytes.len() as u64));
    }
    let mime = if matches!(name, "index.m3u8" | "stream.m3u8" | "audio.m3u8") {
        "application/vnd.apple.mpegurl"
    } else if airplay && fragment {
        "video/iso.segment"
    } else if name.starts_with("audio-") {
        "audio/mp4"
    } else {
        "video/mp4"
    };
    write!(
        socket,
        "HTTP/1.1 200 OK\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nCache-Control: no-store\r\n{CORS}Connection: close\r\n\r\n",
        bytes.len()
    )?;
    if method == "GET" {
        let mut remaining = bytes.as_slice();
        while !remaining.is_empty() {
            if stop.load(Ordering::Acquire) {
                return Ok(());
            }
            match socket.write(remaining) {
                Ok(0) => return Err(ErrorKind::WriteZero.into()),
                Ok(n) => {
                    if fragment {
                        delivery.record(|r| r.fragment_bytes_written += n as u64);
                    }
                    remaining = &remaining[n..];
                }
                Err(error) if error.kind() == ErrorKind::Interrupted => continue,
                Err(error) => {
                    if matches!(error.kind(), ErrorKind::TimedOut | ErrorKind::WouldBlock) {
                        delivery.record(|r| r.write_timeouts += 1);
                    }
                    return Err(error);
                }
            }
        }
        delivery.record(|report| report.resource_mut(name).sent += 1);
    }
    Ok(())
}
#[cfg(test)]
#[path = "presentation_server_tests.rs"]
mod tests;

//! Explicit public media relay for decoded-PCM input; no Aède credentials or filesystem access.
use crate::podcast::{PublicMediaResolver, media_address};
use std::{
    collections::VecDeque,
    io::{Read, Write},
    net::{TcpListener, TcpStream},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicUsize, Ordering},
    },
    thread,
    time::{Duration, Instant},
};
static CONNECTIONS: AtomicUsize = AtomicUsize::new(0);
use ureq::{ResponseExt, unversioned::transport::DefaultConnector};
#[path = "media_proxy_http.rs"]
mod http;
#[path = "media_proxy_playlist.rs"]
mod playlist;
/// One opaque loopback relay, retired with the initiating session/media element.
pub struct MediaProxy {
    url: String,
    stop: Arc<AtomicBool>,
    worker: Option<thread::JoinHandle<()>>,
}
struct Shared {
    host: String,
    prefix: String,
    stop: Arc<AtomicBool>,
    active: AtomicUsize,
    resources: Mutex<VecDeque<(u64, String)>>,
    next: std::sync::atomic::AtomicU64,
    current: Box<dyn Fn() -> Result<(), String> + Send + Sync>,
    agent: ureq::Agent,
}
impl Shared {
    fn register(&self, address: &str) -> Result<String, String> {
        let address = media_address(address)?.to_string();
        let mut items = self
            .resources
            .lock()
            .map_err(|_| "Relais des médias indisponible.")?;
        if let Some(index) = items.iter().position(|(_, url)| *url == address) {
            let id = items[index].0;
            if index > 0
                && let Some(item) = items.remove(index)
            {
                items.push_back(item);
            }
            return Ok(format!("http://{}{}{id}", self.host, self.prefix));
        }
        let id = self.next.fetch_add(1, Ordering::Relaxed);
        while items.len() >= 8192
            || items.iter().map(|(_, url)| url.len()).sum::<usize>() + address.len()
                > 8 * 1024 * 1024
        {
            // Keep the root and bound both resource count and signed-URL storage.
            items.remove(1);
        }
        items.push_back((id, address));
        Ok(format!("http://{}{}{id}", self.host, self.prefix))
    }
}
impl MediaProxy {
    /// Bind a private path only after explicit owner admission; DNS and redirects stay public-only.
    pub fn start(
        address: &str,
        current: impl Fn() -> Result<(), String> + Send + Sync + 'static,
    ) -> Result<Self, String> {
        media_address(address)?;
        current()?;
        let listener =
            TcpListener::bind("127.0.0.1:0").map_err(|_| "Relais des médias indisponible.")?;
        listener
            .set_nonblocking(true)
            .map_err(|_| "Relais des médias indisponible.")?;
        let host = listener
            .local_addr()
            .map_err(|_| "Relais des médias indisponible.")?
            .to_string();
        let mut token = [0; 24];
        getrandom::fill(&mut token).map_err(|_| "Relais des médias indisponible.")?;
        let prefix = format!(
            "/{}/",
            token.iter().map(|b| format!("{b:02x}")).collect::<String>()
        );
        let stop = Arc::new(AtomicBool::new(false));
        let config = ureq::Agent::config_builder()
            .timeout_connect(Some(Duration::from_secs(8)))
            .timeout_recv_response(Some(Duration::from_secs(8)))
            .timeout_recv_body(Some(Duration::from_secs(8)))
            .max_redirects(5)
            .proxy(None)
            .build();
        let shared = Arc::new(Shared {
            host,
            prefix,
            stop: stop.clone(),
            active: AtomicUsize::new(0),
            resources: Mutex::new(VecDeque::new()),
            next: std::sync::atomic::AtomicU64::new(0),
            current: Box::new(current),
            agent: ureq::Agent::with_parts(
                config,
                DefaultConnector::default(),
                PublicMediaResolver,
            ),
        });
        let url = shared.register(address)?;
        let worker = thread::Builder::new()
            .name("media-relay".into())
            .spawn(move || {
                while !shared.stop.load(Ordering::Acquire) {
                    match listener.accept() {
                        Ok((socket, _)) => {
                            if shared.active.fetch_add(1, Ordering::AcqRel) >= 8 {
                                shared.active.fetch_sub(1, Ordering::AcqRel);
                                continue;
                            }
                            if CONNECTIONS.fetch_add(1, Ordering::AcqRel) >= 32 {
                                CONNECTIONS.fetch_sub(1, Ordering::AcqRel);
                                shared.active.fetch_sub(1, Ordering::AcqRel);
                                continue;
                            }
                            let connection = shared.clone();
                            if thread::Builder::new()
                                .name("media-resource".into())
                                .spawn(move || {
                                    let _ = http::respond(socket, &connection);
                                    connection.active.fetch_sub(1, Ordering::AcqRel);
                                    CONNECTIONS.fetch_sub(1, Ordering::AcqRel);
                                })
                                .is_err()
                            {
                                shared.active.fetch_sub(1, Ordering::AcqRel);
                                CONNECTIONS.fetch_sub(1, Ordering::AcqRel);
                            }
                        }
                        Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                            thread::sleep(Duration::from_millis(10))
                        }
                        Err(_) => break,
                    }
                }
            })
            .map_err(|_| "Relais des médias indisponible.")?;
        Ok(Self {
            url,
            stop,
            worker: Some(worker),
        })
    }
    /// This temporary capability URL must never be logged or persisted as the original media URL.
    pub fn url(&self) -> &str {
        &self.url
    }
}
impl Drop for MediaProxy {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}
#[cfg(test)]
#[path = "media_proxy_tests.rs"]
mod tests;

//! Private loopback command relay; the application remains the only playback authority.
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{
    fs::{self, OpenOptions},
    io::{Read, Write},
    net::{Ipv4Addr, TcpListener, TcpStream},
    path::{Path, PathBuf},
    sync::{
        Arc,
        atomic::{AtomicBool, Ordering},
    },
    thread::{self, JoinHandle},
    time::{Duration, Instant},
};
/// Narrow command vocabulary; no paths, credentials, shell or arbitrary IPC are accepted.
#[derive(Clone, Debug, Deserialize, Serialize)]
#[serde(deny_unknown_fields)]
pub struct Request {
    /// Operation performed by the current application player.
    pub action: String,
    /// Exact unqualified local catalogue identity, required only for play.
    pub reference: Option<String>,
    /// Literal album lookup, used only when no exact reference is supplied.
    pub query: Option<String>,
    /// Typed application command, unavailable to arbitrary IPC or HTTP callers.
    pub command: Option<aede_mcp::application::Command>,
}
impl Request {
    /// Refuse unsupported operations and unrelated fields before dispatch.
    pub fn validate(&self) -> Result<(), String> {
        if self.action == "application" {
            if self.reference.is_some() || self.query.is_some() {
                return Err("Application commands do not accept legacy player fields".into());
            }
            return self
                .command
                .as_ref()
                .ok_or("Missing application command")?
                .validate();
        }
        if self.command.is_some() {
            return Err("Only application accepts a command".into());
        }
        let valid = if self.action == "play" {
            (self.query.is_none()
                && self.reference.as_ref().is_some_and(|value| {
                    value.len() <= 8192
                        && !value.chars().any(char::is_control)
                        && ["release:", "artist:", "track:"].iter().any(|kind| {
                            value
                                .strip_prefix(kind)
                                .is_some_and(|key| !key.is_empty() && !key.starts_with("@phemios/"))
                        })
                }))
                || (self.reference.is_none()
                    && self.query.as_ref().is_some_and(|query| {
                        !query.trim().is_empty()
                            && query.len() <= 512
                            && !query.chars().any(char::is_control)
                    }))
        } else {
            self.reference.is_none()
                && self.query.is_none()
                && matches!(
                    self.action.as_str(),
                    "status" | "pause" | "resume" | "next" | "previous" | "stop"
                )
        };
        valid
            .then_some(())
            .ok_or_else(|| "Invalid Phémios player command".into())
    }
}
/// The host validates the captured session and acknowledges its UI's existing player operation.
pub type Handler = Arc<dyn Fn(Request) -> Result<Value, String> + Send + Sync>;
#[derive(Deserialize)]
#[serde(deny_unknown_fields)]
struct Envelope {
    token: String,
    request: Request,
}
/// One ephemeral listener and an owner-readable descriptor. Dropping it retires this registration.
pub struct Server {
    stop: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
    path: PathBuf,
    token: String,
}
impl Server {
    /// Publish a private descriptor beside the configured managed catalogue.
    pub fn start(path: PathBuf, catalogue: PathBuf, handler: Handler) -> Result<Self, String> {
        let parent = path.parent().ok_or("Invalid control descriptor")?;
        crate::private_storage::create_root(parent)?;
        if let Ok(metadata) = fs::symlink_metadata(&path) {
            if !metadata.is_file() {
                return Err("Invalid control descriptor".into());
            }
            #[cfg(unix)]
            {
                use std::os::unix::fs::PermissionsExt;
                if metadata.permissions().mode() & 0o077 != 0 {
                    return Err("Control descriptor must be private".into());
                }
            }
        }
        let listener = TcpListener::bind((Ipv4Addr::LOCALHOST, 0)).map_err(|e| e.to_string())?;
        let address = listener.local_addr().map_err(|e| e.to_string())?;
        listener.set_nonblocking(true).map_err(|e| e.to_string())?;
        let mut bytes = [0; 32];
        getrandom::fill(&mut bytes).map_err(|e| e.to_string())?;
        let token: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();
        let descriptor =
            json!({"version":1,"address":address.to_string(),"token":token,"catalogue":catalogue});
        let pending = path.with_extension(format!("{}.pending", &token[..16]));
        let mut options = OpenOptions::new();
        options.write(true).create_new(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let result = (|| {
            let mut file = options.open(&pending).map_err(|e| e.to_string())?;
            file.write_all(descriptor.to_string().as_bytes())
                .map_err(|e| e.to_string())?;
            file.sync_all().map_err(|e| e.to_string())?;
            fs::rename(&pending, &path).map_err(|e| e.to_string())
        })();
        if result.is_err() {
            let _ = fs::remove_file(&pending);
        }
        result?;
        let stop = Arc::new(AtomicBool::new(false));
        let held = stop.clone();
        let secret = token.clone();
        let registration = path.clone();
        let worker = thread::spawn(move || {
            let mut clients: Vec<JoinHandle<()>> = Vec::new();
            while !held.load(Ordering::Acquire) {
                clients.retain(|client| !client.is_finished());
                // Let completed requests retire before accepting another connection.
                // Otherwise an already-acknowledged worker can transiently fill the
                // bound and cause the next sequential request to be reset.
                if clients.len() >= 4 {
                    thread::sleep(Duration::from_millis(20));
                    continue;
                }
                match listener.accept() {
                    Ok((socket, peer)) if peer.ip().is_loopback() => {
                        let handler = handler.clone();
                        let secret = secret.clone();
                        let active = held.clone();
                        let registration = registration.clone();
                        clients.push(thread::spawn(move || {
                            let _ = respond(socket, &secret, &active, &registration, &handler);
                        }));
                    }
                    Ok(_) => {}
                    Err(error) if error.kind() == std::io::ErrorKind::WouldBlock => {
                        thread::sleep(Duration::from_millis(20))
                    }
                    Err(_) => break,
                }
            }
            for client in clients {
                let _ = client.join();
            }
        });
        Ok(Self {
            stop,
            worker: Some(worker),
            path,
            token,
        })
    }
}
impl Drop for Server {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Release);
        // A replacement registration owns its own descriptor; never delete it here.
        if registered(&self.path, &self.token) {
            let _ = fs::remove_file(&self.path);
        }
        if let Some(worker) = self.worker.take() {
            let _ = worker.join();
        }
    }
}
// Replacing the published descriptor also retires an older, still-live listener.
fn registered(path: &Path, token: &str) -> bool {
    let read = || -> Option<Value> {
        let metadata = fs::symlink_metadata(path).ok()?;
        if !metadata.is_file() || metadata.len() > 16_384 {
            return None;
        }
        let mut bytes = Vec::new();
        fs::File::open(path)
            .ok()?
            .take(16_385)
            .read_to_end(&mut bytes)
            .ok()?;
        if bytes.len() > 16_384 {
            return None;
        }
        serde_json::from_slice(&bytes).ok()
    };
    read().is_some_and(|row| row["token"] == token)
}
fn respond(
    mut socket: TcpStream,
    token: &str,
    stop: &AtomicBool,
    registration: &Path,
    handler: &Handler,
) -> Result<(), String> {
    socket
        .set_write_timeout(Some(Duration::from_secs(3)))
        .map_err(|e| e.to_string())?;
    // Invalid/oversized framing closes the connection without dispatch. A whole-frame
    // deadline prevents trickled bytes from retaining one of the four workers forever.
    let line = frame(&mut socket, 16_384, Duration::from_secs(3))?;
    let result = (|| {
        let message: Envelope =
            serde_json::from_str(&line).map_err(|_| "Invalid player command")?;
        if message.token != token
            || stop.load(Ordering::Acquire)
            || !registered(registration, token)
        {
            return Err("Player registration expired or refused".into());
        }
        message.request.validate()?;
        handler(message.request)
    })();
    let reply = match result {
        Ok(value) => json!({"ok":true,"result":value}),
        Err(error) => json!({"ok":false,"error":error}),
    };
    writeln!(socket, "{reply}").map_err(|e| e.to_string())
}
fn frame(socket: &mut TcpStream, limit: usize, timeout: Duration) -> Result<String, String> {
    let deadline = Instant::now() + timeout;
    let mut bytes = Vec::new();
    loop {
        let remaining = deadline
            .checked_duration_since(Instant::now())
            .ok_or("Player frame timed out")?;
        socket
            .set_read_timeout(Some(remaining))
            .map_err(|_| "Player transport unavailable")?;
        let mut chunk = [0; 1024];
        let capacity = chunk.len().min(limit + 1 - bytes.len());
        let count = socket
            .read(&mut chunk[..capacity])
            .map_err(|_| "Incomplete player frame")?;
        if count == 0 {
            return Err("Incomplete player frame".into());
        }
        bytes.extend_from_slice(&chunk[..count]);
        if let Some(end) = bytes.iter().position(|byte| *byte == b'\n') {
            if end + 1 > limit {
                return Err("Player frame exceeds its limit".into());
            }
            bytes.truncate(end + 1);
            return String::from_utf8(bytes).map_err(|_| "Invalid player frame encoding".into());
        }
        if bytes.len() > limit {
            return Err("Player frame exceeds its limit".into());
        }
    }
}

#[cfg(test)]
#[path = "local_control_tests.rs"]
mod tests;

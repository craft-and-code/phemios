//! Bounded local diagnostics; only allowlisted summaries reach the background writer.
//! Rotation, export and clear share one actor to preserve ordering and fixed-file ownership.
#[cfg(target_os = "macos")]
#[path = "diagnostic_cast.rs"]
mod cast;
#[path = "diagnostic_events.rs"]
mod events;
use serde_json::{Value, json};
use std::{
    fs::{self, File, OpenOptions},
    io::Write,
    path::{Path, PathBuf},
    sync::{
        Arc, OnceLock,
        atomic::{AtomicBool, AtomicU64, Ordering},
        mpsc::{self, SyncSender},
    },
    time::{Duration, SystemTime, UNIX_EPOCH},
};

const FILE_LIMIT: u64 = 512 * 1024;
const FILES: usize = 3;
const QUEUE: usize = 256;
static ACTIVE: OnceLock<Journal> = OnceLock::new();

enum Message {
    Event(u64, Value),
    Export(SyncSender<Result<String, String>>),
    Clear(SyncSender<Result<(), String>>),
    Tail(SyncSender<Result<Value, String>>),
    Flush(SyncSender<()>),
}

/// One process-owned logger with bounded, nonblocking event admission.
#[derive(Clone)]
pub struct Journal {
    sender: SyncSender<Message>,
    dropped: Arc<AtomicU64>,
    failed: Arc<AtomicBool>,
}
impl Journal {
    /// Start a private rotating journal. Failure does not install a global logger.
    pub fn install(root: PathBuf, app_version: &str, embedded: &Value) -> Result<Self, String> {
        let journal = Self::open(root, events::header(app_version, embedded))?;
        ACTIVE
            .set(journal.clone())
            .map_err(|_| "Le journal est déjà démarré.")?;
        Ok(journal)
    }
    fn open(root: PathBuf, header: Value) -> Result<Self, String> {
        let mut store = Store::open(root, header)?;
        let (sender, receiver) = mpsc::sync_channel(QUEUE);
        let journal = Self {
            sender,
            dropped: Arc::default(),
            failed: Arc::default(),
        };
        let counters = (journal.dropped.clone(), journal.failed.clone());
        std::thread::Builder::new()
            .name("diagnostic-writer".into())
            .spawn(move || {
                while let Ok(message) = receiver.recv() {
                    match message {
                        Message::Event(at, event) => {
                            if store.append_at(event, at).is_err() {
                                counters.1.store(true, Ordering::Relaxed);
                            }
                        }
                        Message::Export(reply) => {
                            let result = store.export(
                                counters.0.load(Ordering::Relaxed),
                                counters.1.load(Ordering::Relaxed),
                            );
                            let _ = reply.send(result);
                        }
                        Message::Tail(reply) => {
                            let result = store.tail().map(|mut value| {
                                value["dropped_events"] = counters.0.load(Ordering::Relaxed).into();
                                value["incomplete"] = (value["incomplete"] == true
                                    || counters.1.load(Ordering::Relaxed))
                                .into();
                                value
                            });
                            let _ = reply.send(result);
                        }
                        Message::Flush(reply) => {
                            let _ = reply.send(());
                        }
                        Message::Clear(reply) => {
                            let result = store.clear();
                            if result.is_ok() {
                                counters.0.store(0, Ordering::Relaxed);
                                counters.1.store(false, Ordering::Relaxed);
                            }
                            let _ = reply.send(result);
                        }
                    }
                }
            })
            .map_err(|_| "Le journal de diagnostic ne peut pas démarrer.")?;
        Ok(journal)
    }
    fn record(&self, event: Value) {
        if self.sender.try_send(Message::Event(now(), event)).is_err() {
            self.dropped.fetch_add(1, Ordering::Relaxed);
        }
    }
    /// Describe logger health without returning its directory or events.
    pub fn status(&self) -> Value {
        json!({"available":true,"incomplete":self.failed.load(Ordering::Relaxed),"dropped":self.dropped.load(Ordering::Relaxed)})
    }
    /// Flush earlier events and export one bounded JSON document, on a non-audio thread.
    pub fn export(&self) -> Result<String, String> {
        let (sender, receiver) = mpsc::sync_channel(1);
        self.sender
            .try_send(Message::Export(sender))
            .map_err(|_| "Le journal est occupé. Réessayez.")?;
        receiver
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| "Le journal ne répond pas.")?
    }
    /// Return the latest 200 sanitized entries through the existing ordered writer.
    pub fn tail(&self) -> Result<Value, String> {
        let (sender, receiver) = mpsc::sync_channel(1);
        self.sender
            .try_send(Message::Tail(sender))
            .map_err(|_| "Le journal est occupé. Réessayez.")?;
        receiver
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| "Le journal ne répond pas.")?
    }
    /// Drain earlier accepted events before normal shutdown, with a bounded wait.
    pub fn flush(&self) -> Result<(), String> {
        let (sender, receiver) = mpsc::sync_channel(1);
        self.sender
            .try_send(Message::Flush(sender))
            .map_err(|_| "Le journal est occupé. Réessayez.")?;
        receiver
            .recv_timeout(Duration::from_millis(500))
            .map_err(|_| "Le journal ne répond pas.".into())
    }
    /// Erase only this journal's three fixed files; preserve the current build header.
    pub fn clear(&self) -> Result<(), String> {
        let (sender, receiver) = mpsc::sync_channel(1);
        self.sender
            .try_send(Message::Clear(sender))
            .map_err(|_| "Le journal est occupé. Réessayez.")?;
        receiver
            .recv_timeout(Duration::from_secs(5))
            .map_err(|_| "Le journal ne répond pas.")?
    }
}
fn record(event: impl FnOnce() -> Value) {
    if let Some(journal) = ACTIVE.get() {
        journal.record(event());
    }
}
/// Record a request attempt without its authority, query, body or account.
pub fn http(method: &str, path: &str, status: Option<u16>, code: Option<&str>, elapsed: Duration) {
    record(|| events::http(method, path, status, code, elapsed));
}
/// Record a failed native request with a fixed reason, excluding arbitrary exception text.
pub fn request_failure(method: &str, path: &str, error: &str) {
    record(|| events::request_failure(method, path, error));
}
/// Retain only numeric audio health and fixed transport/status labels.
pub fn playback(snapshot: &Value) {
    record(|| events::playback(snapshot));
}
/// Summarize a fixed native operation; arbitrary error text and arguments are discarded.
pub fn ipc(command: &str, outcome: &str, elapsed_ms: u64) {
    record(|| events::ipc(command, outcome, elapsed_ms));
}
/// Record one finished Cast attempt, retaining only known outcomes and numeric delivery evidence.
#[cfg(target_os = "macos")]
pub fn cast_finished(
    elapsed: Duration,
    started: bool,
    replace: bool,
    failed: bool,
    delivery: &crate::presentation_server::DeliveryReport,
    receiver: &aede_devices::CastLiveReport,
) {
    record(|| cast::finished(elapsed, started, replace, failed, delivery, receiver));
}
/// Record a fixed application lifecycle/frontend fault label.
pub fn lifecycle(code: &str) {
    record(|| events::lifecycle(code));
}

/// Record a panic's compiler source location, excluding the panic payload and full path.
pub fn native_panic(file: &str, line: u32) {
    record(|| events::panic(file, line));
}

/// Retain a JavaScript fault class and code location, never its message or stack.
pub fn frontend(name: &str, file: &str, line: u32, column: u32) {
    record(|| events::frontend(name, file, line, column));
}

fn now() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap_or_default()
        .as_millis()
        .min(u128::from(u64::MAX)) as u64
}
fn failure(_: impl std::fmt::Display) -> String {
    "Le journal de diagnostic est inaccessible ou invalide.".into()
}
struct Store {
    _lock: File,
    root: PathBuf,
    header: Value,
    file: Option<File>,
    size: u64,
    last_audio: Option<(Value, std::time::Instant)>,
    recent: Option<std::collections::VecDeque<Value>>,
    revision: u64,
    skipped: u64,
}
impl Store {
    fn path(&self, index: usize) -> PathBuf {
        self.root.join(format!("diagnostic-{index}.jsonl"))
    }
    fn regular(path: &Path) -> Result<bool, String> {
        match fs::symlink_metadata(path) {
            Ok(meta)
                if meta.is_file() && !meta.file_type().is_symlink() && meta.len() <= FILE_LIMIT =>
            {
                Ok(true)
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(false),
            _ => Err(failure("invalid file")),
        }
    }
    fn open(root: PathBuf, header: Value) -> Result<Self, String> {
        crate::private_storage::create_root(&root)?;
        let lock_path = root.join("diagnostic.lock");
        Self::regular(&lock_path)?;
        let mut options = OpenOptions::new();
        options.read(true).write(true).create(true).truncate(false);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            options.mode(0o600);
        }
        let lock = options.open(lock_path).map_err(failure)?;
        lock.try_lock()
            .map_err(|_| "Le journal est déjà utilisé par une autre instance de Phémios.")?;
        let mut store = Self {
            _lock: lock,
            root,
            header,
            file: None,
            size: 0,
            last_audio: None,
            recent: None,
            revision: 0,
            skipped: 0,
        };
        for index in 0..FILES {
            Self::regular(&store.path(index))?;
        }
        store.append(store.header.clone())?;
        Ok(store)
    }
    fn append(&mut self, event: Value) -> Result<(), String> {
        self.append_at(event, now())
    }
    fn append_at(&mut self, event: Value, at: u64) -> Result<(), String> {
        if event["category"] == "playback" {
            if self.last_audio.as_ref().is_some_and(|(last, when)| {
                last == &event && when.elapsed() < Duration::from_secs(5)
            }) {
                return Ok(());
            }
            self.last_audio = Some((event.clone(), std::time::Instant::now()));
        }
        let build = event["category"] == "build";
        let entry = json!({"at":at,"event":event});
        let mut bytes = serde_json::to_vec(&entry).map_err(failure)?;
        bytes.push(b'\n');
        if bytes.len() > 8192 {
            return Err(failure("large event"));
        }
        if self.file.is_none() {
            Self::regular(&self.path(0))?;
            self.size = fs::metadata(self.path(0))
                .map(|meta| meta.len())
                .unwrap_or(0);
        }
        if self.size + bytes.len() as u64 > FILE_LIMIT {
            self.file.take();
            for index in (1..FILES).rev() {
                if Self::regular(&self.path(index))? {
                    fs::remove_file(self.path(index)).map_err(failure)?;
                }
                if Self::regular(&self.path(index - 1))? {
                    fs::rename(self.path(index - 1), self.path(index)).map_err(failure)?;
                }
            }
            self.size = 0;
            if !build {
                self.append_at(self.header.clone(), at)?;
            }
        }
        if self.file.is_none() {
            let mut options = OpenOptions::new();
            options.append(true).create(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                options.mode(0o600);
            }
            self.file = Some(options.open(self.path(0)).map_err(failure)?);
        }
        self.file
            .as_mut()
            .ok_or_else(|| failure("missing writer"))?
            .write_all(&bytes)
            .map_err(failure)?;
        self.size += bytes.len() as u64;
        self.revision = self.revision.saturating_add(1);
        if let Some(recent) = &mut self.recent {
            recent.push_back(entry);
            while recent.len() > 200 {
                recent.pop_front();
            }
        }
        Ok(())
    }
    fn read_entries(&self) -> Result<(Vec<Value>, u64), String> {
        let mut entries = Vec::new();
        let mut skipped = 0u64;
        for index in (0..FILES).rev() {
            if Self::regular(&self.path(index))? {
                let bytes = fs::read(self.path(index)).map_err(failure)?;
                if bytes.len() as u64 > FILE_LIMIT {
                    return Err(failure("large journal"));
                }
                for line in bytes
                    .split(|byte| *byte == b'\n')
                    .filter(|line| !line.is_empty())
                {
                    if line.len() > 8192 {
                        skipped += 1;
                        continue;
                    }
                    match serde_json::from_slice::<Value>(line)
                        .ok()
                        .and_then(|entry| events::clean_entry(&entry).ok())
                    {
                        Some(entry) => entries.push(entry),
                        None => skipped += 1,
                    }
                }
            }
        }
        Ok((entries, skipped))
    }
    fn export(&self, dropped: u64, incomplete: bool) -> Result<String, String> {
        let (entries, skipped) = self.read_entries()?;
        serde_json::to_string_pretty(&json!({"format":"phemios-diagnostics","version":1,"exported_at":now(),"build":self.header,"dropped_events":dropped,"incomplete":incomplete || skipped > 0,"skipped_records":skipped,"events":entries})).map_err(failure)
    }
    fn tail(&mut self) -> Result<Value, String> {
        if self.recent.is_none() {
            let (entries, skipped) = self.read_entries()?;
            let skip = entries.len().saturating_sub(200);
            self.recent = Some(entries.into_iter().skip(skip).collect());
            self.skipped = skipped;
        }
        Ok(
            json!({"revision":self.revision,"entries":self.recent,"limit":200,"incomplete":self.skipped>0,"skipped_records":self.skipped}),
        )
    }
    fn clear(&mut self) -> Result<(), String> {
        self.file.take();
        for index in 0..FILES {
            if Self::regular(&self.path(index))? {
                fs::remove_file(self.path(index)).map_err(failure)?;
            }
        }
        self.size = 0;
        self.last_audio = None;
        self.recent = None;
        self.skipped = 0;
        self.append(self.header.clone())
    }
}

#[cfg(test)]
#[path = "diagnostics_tests.rs"]
mod tests;

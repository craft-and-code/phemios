//! The main process never loads libVLC or relaxes library validation. A finite private pipe
//! controls a credential-free native reader; only normalized PCM reaches the common DSP.
use crate::{
    Command, Pcm, Snapshot, Source,
    controls::{Presentation, Request as Asked},
    wire::{self, Input, Output},
};
use std::{
    io::{BufReader, BufWriter},
    path::PathBuf,
    process::{Command as Process, Stdio},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant},
};
type Reply = mpsc::SyncSender<Result<(), String>>;
type Request = (Command, Reply);
type Pending = (u64, Reply, Instant);
/// One owned decoder process with bounded transport, PCM and stop lifetime.
pub struct Session {
    commands: mpsc::SyncSender<Request>,
    stop: Arc<AtomicBool>,
    handle: Option<thread::JoinHandle<()>>,
    state: Arc<Mutex<Snapshot>>,
    closed: Arc<AtomicBool>,
    presentation: Arc<Mutex<Presentation>>,
    /// Only normalized decoded source PCM, without its own device output.
    pub pcm: Pcm,
}
impl Session {
    /// Start the exact packaged reader with one explicitly selected native source.
    pub fn spawn(
        program: PathBuf,
        runtime: PathBuf,
        source: Source,
        current: impl Fn() -> Result<bool, String> + Send + 'static,
        asked: impl Fn(Asked) + Send + 'static,
    ) -> Result<Self, String> {
        if !program.is_absolute() || !runtime.is_absolute() {
            return Err("Lecteur vidéo natif invalide.".into());
        }
        current()?;
        let mut process = Process::new(program);
        process.env_clear();
        for name in [
            "HOME",
            "USER",
            "TMPDIR",
            "TMP",
            "TEMP",
            "LANG",
            "LC_ALL",
            "PATH",
            "DISPLAY",
            "GDK_BACKEND",
            "WAYLAND_DISPLAY",
            "XAUTHORITY",
            "XDG_RUNTIME_DIR",
            "XDG_DATA_DIRS",
            "DBUS_SESSION_BUS_ADDRESS",
            "SystemRoot",
            "SystemDrive",
            "WINDIR",
            "USERPROFILE",
            "LOCALAPPDATA",
            "__CF_USER_TEXT_ENCODING",
        ] {
            if let Some(value) = std::env::var_os(name) {
                process.env(name, value);
            }
        }
        // Packaged macOS, native Windows and distro Linux place plugins differently.
        let directory = runtime.parent().ok_or("Runtime DVD invalide.")?;
        let candidates = [
            directory.join("plugins"),
            directory.join("vlc/plugins"),
            directory.parent().unwrap_or(directory).join("plugins"),
        ];
        if let Some(plugins) = candidates.into_iter().find(|p| p.is_dir()) {
            process.env("VLC_PLUGIN_PATH", plugins);
        }
        #[cfg(target_os = "linux")]
        process.env("GDK_BACKEND", "x11"); // libVLC 3 embeds an X11 drawable, including through XWayland.
        let mut child = process
            .arg("--stdio")
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .stderr(Stdio::null())
            .spawn()
            .map_err(|_| "Lecteur DVD auxiliaire absent ou indisponible. Reconstruisez Phémios.")?;
        let stdin = child.stdin.take().ok_or("Canal DVD indisponible.")?;
        let stdout = child.stdout.take().ok_or("Canal DVD indisponible.")?;
        let mut input = BufWriter::new(stdin);
        if let Err(error) = wire::write(
            &mut input,
            &Input::Open {
                source: source.path().to_path_buf(),
                runtime,
                disc: source.disc().cloned(),
            },
        ) {
            let _ = child.kill();
            let _ = child.wait();
            return Err(error);
        }
        let pcm = Pcm::default();
        let state = Arc::new(Mutex::new(Snapshot {
            status: "connecting".into(),
            ..Snapshot::unopened(&source)
        }));
        let closed = Arc::new(AtomicBool::new(false));
        let stop = Arc::new(AtomicBool::new(false));
        let (commands, requests) = mpsc::sync_channel::<Request>(8);
        let (ready, waiting) = mpsc::sync_channel(1);
        let reading = state.clone();
        let feed = pcm.clone();
        let ended = closed.clone();
        let quitting = stop.clone();
        let presentation = Arc::new(Mutex::new(Presentation::default()));
        let shown = presentation.clone();
        let handle = thread::spawn(move || {
            let (events, received) = mpsc::sync_channel(16);
            let listener = thread::spawn(move || {
                let mut output = BufReader::new(stdout);
                loop {
                    match wire::read_output(&mut output) {
                        Ok(Some(event)) => {
                            if events.send(Ok(event)).is_err() {
                                break;
                            }
                        }
                        Ok(None) => break,
                        Err(error) => {
                            let _ = events.send(Err(error));
                            break;
                        }
                    }
                }
            });
            let mut startup = Some(ready);
            let mut pending: Option<Pending> = None;
            let mut serial = 0_u64;
            let mut paused = false;
            let mut voice = 0;
            let mut normal = false;
            let mut failure = None;
            let mut presented = None;
            while !quitting.load(Ordering::Acquire) {
                match current() {
                    Ok(false) if !paused => {
                        serial += 1;
                        let _ = wire::write(
                            &mut input,
                            &Input::Control {
                                id: serial,
                                command: Command::Pause,
                            },
                        );
                        feed.await_frames();
                        voice = 0;
                        paused = true;
                    }
                    Ok(_) => {}
                    Err(e) => {
                        failure = Some(e);
                        break;
                    }
                }
                match feed.take_drained().and_then(|epoch| {
                    epoch.map_or(Ok(()), |epoch| {
                        wire::write(&mut input, &Input::Drained { epoch })
                    })
                }) {
                    Ok(()) => {}
                    Err(error) => {
                        failure = Some(error);
                        break;
                    }
                }
                // The window draws its bar from this; a failed write ends the pipe below anyway.
                if let Some(next) = shown.lock().ok().map(|next| *next)
                    && startup.is_none()
                    && presented != Some(next)
                {
                    let _ = wire::write(&mut input, &Input::Present { presentation: next });
                    presented = Some(next);
                }
                if pending
                    .as_ref()
                    .is_some_and(|(_, _, at)| at.elapsed() > Duration::from_secs(4))
                {
                    failure = Some("Le lecteur vidéo ne répond pas.".into());
                    break;
                }
                if pending.is_none()
                    && let Ok((command, reply)) = requests.try_recv()
                {
                    serial += 1;
                    if matches!(command, Command::Play) {
                        paused = false;
                    }
                    if matches!(command, Command::Pause) {
                        paused = true;
                    }
                    if !paused && command.changes_audio() {
                        voice = serial;
                        feed.await_frames();
                    }
                    if paused {
                        voice = 0;
                    }
                    if paused {
                        feed.await_frames();
                    }
                    if let Err(error) = wire::write(
                        &mut input,
                        &Input::Control {
                            id: serial,
                            command,
                        },
                    ) {
                        let _ = reply.send(Err(error.clone()));
                        failure = Some(error);
                        break;
                    }
                    pending = Some((serial, reply, Instant::now()));
                }
                match received.recv_timeout(Duration::from_millis(5)) {
                    Ok(Ok(Output::Ready { state })) => {
                        if let Ok(mut s) = reading.lock() {
                            *s = state;
                        }
                        if let Some(ready) = startup.take() {
                            let _ = ready.send(Ok(()));
                        }
                    }
                    Ok(Ok(Output::State { state })) => {
                        if let Ok(mut s) = reading.lock() {
                            *s = state;
                        }
                    }
                    Ok(Ok(Output::Frames {
                        generation,
                        format,
                        frames,
                    })) => {
                        if !paused
                            && generation == voice
                            && let Err(error) = feed.remote(format, &frames)
                        {
                            failure = Some(error);
                            break;
                        }
                    }
                    Ok(Ok(Output::End { generation, epoch })) => {
                        if !paused
                            && generation == voice
                            && let Err(error) = feed.end(epoch)
                        {
                            failure = Some(error);
                            break;
                        }
                    }
                    Ok(Ok(Output::Reply { id, error })) => {
                        match feed.take_drained().and_then(|epoch| {
                            epoch.map_or(Ok(()), |epoch| {
                                wire::write(&mut input, &Input::Drained { epoch })
                            })
                        }) {
                            Ok(()) => {}
                            Err(error) => {
                                failure = Some(error);
                                break;
                            }
                        }
                        if pending
                            .as_ref()
                            .is_some_and(|(expected, _, _)| *expected == id)
                            && let Some((_, reply, _)) = pending.take()
                        {
                            let _ = reply.send(error.map_or(Ok(()), Err));
                        }
                    }
                    Ok(Ok(Output::Request { request })) => asked(request),
                    Ok(Ok(Output::Failure { message })) => {
                        failure = Some(message);
                        break;
                    }
                    Ok(Ok(Output::Closed)) => {
                        normal = true;
                        break;
                    }
                    Ok(Err(error)) => {
                        failure = Some(error);
                        break;
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                }
            }
            let error = failure.unwrap_or_else(|| "Le lecteur vidéo s’est arrêté.".into());
            if !normal && !quitting.load(Ordering::Acquire) {
                feed.fail(error.clone());
            }
            if let Some(ready) = startup {
                let _ = ready.send(Err(error.clone()));
            }
            if let Some((_, reply, _)) = pending {
                let _ = reply.send(Err(error.clone()));
            }
            if let Ok(mut state) = reading.lock() {
                state.status = if normal { "idle" } else { "error" }.into();
                state.error = if normal { String::new() } else { error };
            }
            ended.store(true, Ordering::Release);
            feed.retire();
            let _ = wire::write(&mut input, &Input::Close);
            let deadline = Instant::now() + Duration::from_secs(2);
            while Instant::now() < deadline {
                if !matches!(child.try_wait(), Ok(None)) {
                    break;
                }
                thread::sleep(Duration::from_millis(5));
            }
            let _ = child.kill();
            let _ = child.wait();
            drop(input);
            drop(received);
            let _ = listener.join();
        });
        let mut session = Self {
            commands,
            stop,
            handle: Some(handle),
            state,
            closed,
            presentation,
            pcm,
        };
        match waiting.recv_timeout(Duration::from_secs(35)) {
            Ok(Ok(())) => Ok(session),
            Ok(Err(e)) => {
                session.close()?;
                Err(e)
            }
            Err(_) => {
                session.close()?;
                Err("Le lecteur vidéo ne répond pas.".into())
            }
        }
    }
    /// Exact acknowledged transport command, never a shell/URL/option string.
    pub fn command(&self, command: Command) -> Result<(), String> {
        let (tx, rx) = mpsc::sync_channel(1);
        self.commands
            .try_send((command, tx))
            .map_err(|_| "Le lecteur vidéo est occupé ou arrêté.")?;
        rx.recv_timeout(Duration::from_secs(5))
            .map_err(|_| "Le lecteur vidéo ne répond pas.")?
    }
    /// Update the language and volume drawn on the picture.
    pub fn present(&self, next: Presentation) {
        if let Ok(mut held) = self.presentation.lock() {
            *held = next;
        }
    }
    /// A bounded observation of this one native reader.
    pub fn snapshot(&self) -> Result<Snapshot, String> {
        self.state
            .lock()
            .map(|s| s.clone())
            .map_err(|_| "État DVD indisponible.".into())
    }
    /// The reader has closed or failed; no future PCM can be admitted.
    pub fn closed(&self) -> bool {
        self.closed.load(Ordering::Acquire)
    }
    /// Stop only this child and its pipe, without touching another playback scope.
    pub fn close(&mut self) -> Result<(), String> {
        self.stop.store(true, Ordering::Release);
        self.pcm.retire();
        if let Some(handle) = self.handle.take() {
            handle.join().map_err(|_| "Arrêt DVD interrompu.")?;
        }
        Ok(())
    }
}
impl Drop for Session {
    fn drop(&mut self) {
        let _ = self.close();
    }
}

use crate::{
    Disc, Pcm, Source,
    api::{Api, Ptr, Stats, Track},
    audio,
    disc::Programme,
};
use serde::{Deserialize, Serialize};
use std::{
    ffi::{CStr, CString},
    path::PathBuf,
    sync::{Arc, Mutex, mpsc},
    thread,
    time::Duration,
};
/// Finite DVD navigation commands. No native option, path or arbitrary URL is accepted.
#[derive(Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Command {
    Play,
    Pause,
    Menu,
    Navigate { direction: u32 },
    Title { index: i32 },
    Chapter { index: i32 },
    Audio { id: i32 },
    Subtitle { id: i32 },
    Seek { position_ms: i64 },
}
impl Command {
    /// A timeline/stream boundary must retire PCM already queued on the private pipe.
    pub fn changes_audio(&self) -> bool {
        matches!(
            self,
            Self::Play
                | Self::Menu
                | Self::Title { .. }
                | Self::Chapter { .. }
                | Self::Audio { .. }
                | Self::Seek { .. }
                | Self::Navigate { direction: 0 | 5 }
        )
    }
}
/// An available audio/subtitle choice.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct Choice {
    /// Runtime-owned track identifier.
    pub id: i32,
    /// Attributed stream label; the codec for a Blu-ray.
    pub label: String,
    /// Three-letter code stated by a Blu-ray, or empty.
    #[serde(default)]
    pub language: String,
    /// Stated by a Blu-ray audio stream only.
    #[serde(default)]
    pub multichannel: Option<bool>,
}
/// Bounded observation of the current DVD; it never exposes local paths.
#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Snapshot {
    /// Display filename/volume label.
    pub name: String,
    /// Actual libVLC transport state.
    pub status: String,
    /// Decoder media time, in milliseconds.
    pub position_ms: i64,
    /// Unknown/menu durations are zero, not an inferred runtime.
    pub duration_ms: i64,
    /// Current zero-based DVD title.
    pub title: i32,
    /// Number of available titles, including the menu.
    pub titles: i32,
    /// Current zero-based chapter.
    pub chapter: i32,
    /// Number of chapters in the selected title.
    pub chapters: i32,
    /// Selected audio identifier.
    pub audio: i32,
    /// Selected subtitle identifier, including -1 for disabled.
    pub subtitle: i32,
    /// Bounded available audio choices.
    pub audios: Vec<Choice>,
    /// Bounded available subtitle choices.
    pub subtitles: Vec<Choice>,
    /// Sanitized actionable error.
    pub error: String,
    /// Video frames confirmed by libVLC output, for bounded diagnostics.
    pub displayed_pictures: i32,
    /// Actual decoded audio format, absent for an audio-free menu.
    pub audio_format: Option<crate::Format>,
    /// Lengths of a Blu-ray's programmes, in milliseconds. A DVD has none: its menus list them.
    pub programmes: Vec<i64>,
    /// Blu-ray programmes that could not be read.
    pub unreadable: u32,
}
impl Snapshot {
    /// Facts known before the decoder starts.
    pub fn unopened(source: &Source) -> Self {
        let mut state = Self {
            name: source.name.clone(),
            status: "idle".into(),
            subtitle: -1,
            ..Default::default()
        };
        if let Some(disc) = source.disc() {
            state.describe(disc, disc.longest(), 0);
        }
        state
    }
    pub(crate) fn describe(&mut self, disc: &Disc, title: usize, position: i64) {
        self.programmes = disc.programmes.iter().map(Programme::duration).collect();
        self.unreadable = disc.unreadable;
        self.titles = disc.programmes.len() as i32;
        self.title = title as i32;
        if let Some(programme) = disc.programmes.get(title) {
            self.position_ms = position;
            self.duration_ms = programme.duration();
            self.chapter = programme.chapter(position);
            self.chapters = programme.chapters.len() as i32;
            self.audios = programme.audios.clone();
            self.subtitles = programme.subtitles.clone();
            if !self.subtitles.is_empty() {
                self.subtitles.insert(0, Choice::none());
            }
        }
    }
}
impl Choice {
    fn none() -> Self {
        Self {
            id: -1,
            label: String::new(),
            language: String::new(),
            multichannel: None,
        }
    }
}
use folder::Folder;
struct Engine {
    api: Api,
    instance: Ptr,
    media: Ptr,
    player: Ptr,
    pcm: Box<Pcm>,
    source: Source,
    folder: Option<Folder>,
}
impl Engine {
    fn new(runtime: PathBuf, source: Source, drawable: usize, pcm: Pcm) -> Result<Self, String> {
        let api = Api::load(&runtime)?;
        let args = [
            CString::new("--ignore-config"),
            CString::new("--no-audio-time-stretch"),
            CString::new("--no-metadata-network-access"),
            CString::new("--no-video-title-show"),
            CString::new("--no-osd"),
            CString::new("--no-lua"),
            CString::new("--no-media-library"),
            CString::new("--no-snapshot-preview"),
            CString::new("--file-caching=200"),
        ];
        let args = args
            .into_iter()
            .collect::<Result<Vec<_>, _>>()
            .map_err(|_| "Options DVD invalides.")?;
        let pointers = args.iter().map(|s| s.as_ptr()).collect::<Vec<_>>();
        // SAFETY: argument strings remain alive until new returns; subsequent calls use only
        // non-null handles owned by this actor. Drop releases them before unloading the ABI.
        let instance = unsafe { (api.new)(pointers.len() as i32, pointers.as_ptr()) };
        if instance.is_null() {
            return Err("Initialisation libVLC impossible.".into());
        }
        let mut engine = Self {
            api,
            instance,
            media: std::ptr::null_mut(),
            player: std::ptr::null_mut(),
            pcm: Box::new(pcm),
            folder: source.disc().map(Folder::new),
            source,
        };
        let location = engine.source.location()?;
        unsafe {
            if engine.folder.is_none() {
                engine.media = (engine.api.media_new_location)(instance, location.as_ptr());
            }
            engine.player = (engine.api.media_player_new)(instance);
            if engine.player.is_null() || (engine.media.is_null() && engine.folder.is_none()) {
                return Err("Ouverture du lecteur vidéo impossible.".into());
            }
            engine.api.drawable(engine.player, drawable)?;
            engine.pcm.clock((engine.api.clock)());
            if engine.folder.is_none() {
                (engine.api.media_player_set_media)(engine.player, engine.media);
            }
            (engine.api.video_set_key_input)(engine.player, 0);
            // Native-clock PCM64 leaves libVLC without a device output or time-stretch filter.
            (engine.api.audio_set_callbacks)(
                engine.player,
                Some(audio::play),
                Some(audio::pause),
                None,
                Some(audio::flush),
                Some(audio::drain),
                (&mut *engine.pcm as *mut Pcm).cast(),
            );
            (engine.api.audio_set_format)(engine.player, c"S16N".as_ptr(), 48_000, 2);
            (engine.api.audio_set_format_callbacks)(engine.player, Some(audio::setup), None);
        }
        engine.load()?;
        Ok(engine)
    }
    fn apply(&mut self, command: Command) -> Result<(), String> {
        if self.folder.is_some() {
            return self.apply_folder(command);
        }
        let state = self.snapshot(String::new());
        // SAFETY: this actor serializes all controls and retains player for every call.
        unsafe {
            match command {
                Command::Play => {
                    (self.api.media_player_set_pause)(self.player, 0);
                    if (self.api.media_player_play)(self.player) != 0 {
                        return Err(
                            "Lecture DVD impossible : vérifiez le disque et sa protection.".into(),
                        );
                    }
                }
                Command::Pause => {
                    (self.api.media_player_set_pause)(self.player, 1);
                    self.pcm.clear();
                }
                Command::Menu => (self.api.media_player_set_title)(self.player, 0),
                Command::Navigate { direction } if direction <= 5 => {
                    (self.api.media_player_navigate)(self.player, direction)
                }
                Command::Title { index } if index >= 0 && index < state.titles => {
                    (self.api.media_player_set_title)(self.player, index)
                }
                Command::Chapter { index } if index >= 0 && index < state.chapters => {
                    (self.api.media_player_set_chapter)(self.player, index)
                }
                Command::Audio { id } if state.audios.iter().any(|c| c.id == id) => {
                    if (self.api.audio_set_track)(self.player, id) != 0 {
                        return Err("Piste audio DVD indisponible.".into());
                    }
                }
                Command::Subtitle { id } if state.subtitles.iter().any(|c| c.id == id) => {
                    if (self.api.video_set_spu)(self.player, id) != 0 {
                        return Err("Sous-titre DVD indisponible.".into());
                    }
                }
                Command::Seek { position_ms }
                    if position_ms >= 0
                        && state.duration_ms > 0
                        && position_ms <= state.duration_ms =>
                {
                    self.pcm.clear();
                    (self.api.media_player_set_time)(self.player, position_ms);
                }
                _ => return Err("Commande DVD indisponible pour ce titre.".into()),
            }
        }
        Ok(())
    }
    fn tracks(&self, head: *mut Track) -> Vec<Choice> {
        let mut choices = Vec::new();
        let mut current = head;
        // SAFETY: libVLC owns a linked list until the matching release, called exactly once.
        unsafe {
            while !current.is_null() && choices.len() < 64 {
                let item = &*current;
                let label = if item.name.is_null() {
                    format!("#{}", item.id)
                } else {
                    CStr::from_ptr(item.name)
                        .to_string_lossy()
                        .chars()
                        .take(256)
                        .collect()
                };
                choices.push(Choice {
                    id: item.id,
                    label,
                    ..Choice::none()
                });
                current = item.next;
            }
            if !head.is_null() {
                (self.api.track_description_list_release)(head);
            }
        }
        choices
    }
    fn snapshot(&self, name: String) -> Snapshot {
        if self.folder.is_some() {
            return self.folder_snapshot(name);
        }
        let mut stats = Stats::default();
        // SAFETY: the exact libVLC 3 stats layout is writable for this synchronous getter.
        unsafe {
            (self.api.media_get_stats)(self.media, &mut stats);
        }
        // SAFETY: all getters execute on the owning actor before native release.
        unsafe {
            Snapshot {
                name,
                status: match (self.api.media_player_get_state)(self.player) {
                    1..=2 => "connecting",
                    3 => "playing",
                    4 => "paused",
                    6 => "ended",
                    7 => "error",
                    _ => "idle",
                }
                .into(),
                position_ms: (self.api.media_player_get_time)(self.player).max(0),
                duration_ms: (self.api.media_player_get_length)(self.player).max(0),
                title: (self.api.media_player_get_title)(self.player),
                titles: (self.api.media_player_get_title_count)(self.player).clamp(0, 1024),
                chapter: (self.api.media_player_get_chapter)(self.player),
                chapters: (self.api.media_player_get_chapter_count)(self.player).clamp(0, 4096),
                audio: (self.api.audio_get_track)(self.player),
                subtitle: (self.api.video_get_spu)(self.player),
                audios: self.tracks((self.api.audio_get_track_description)(self.player)),
                subtitles: self.tracks((self.api.video_get_spu_description)(self.player)),
                error: String::new(),
                displayed_pictures: stats.displayed_pictures.max(0),
                audio_format: self.pcm.format().ok().flatten(),
                ..Default::default()
            }
        }
    }
}
impl Drop for Engine {
    fn drop(&mut self) {
        self.pcm.retire();
        // SAFETY: stopping/releasing the player joins callbacks before the Box<Pcm> is freed.
        unsafe {
            if !self.player.is_null() {
                (self.api.media_player_stop)(self.player);
                (self.api.media_player_release)(self.player);
            }
            if !self.media.is_null() {
                (self.api.media_release)(self.media);
            }
            (self.api.release)(self.instance);
        }
    }
}
#[path = "engine_folder.rs"]
mod folder;
type Request = (Command, mpsc::SyncSender<Result<(), String>>);
/// One native DVD actor. All controls are acknowledged; stopping never releases direct VLC audio.
pub struct Session {
    commands: mpsc::SyncSender<Request>,
    stop: Arc<std::sync::atomic::AtomicBool>,
    handle: Option<thread::JoinHandle<()>>,
    state: Arc<Mutex<Snapshot>>,
    /// Shared decoded audio, not an output device.
    pub pcm: Pcm,
}
impl Session {
    /// Open an explicit DVD with a retained native drawable and exact-owner liveness predicate.
    ///
    /// # Safety
    /// `drawable` must be a valid native view/window for this platform. The host must
    /// retain it until `close` has joined the decoder, and keep its UI event loop alive.
    pub unsafe fn open(
        runtime: PathBuf,
        source: Source,
        drawable: usize,
        current: impl Fn() -> Result<bool, String> + Send + 'static,
    ) -> Result<Self, String> {
        let name = source.name.clone();
        let pcm = Pcm::default();
        let state = Arc::new(Mutex::new(Snapshot::unopened(&source)));
        let stop = Arc::new(std::sync::atomic::AtomicBool::new(false));
        let (tx, rx) = mpsc::sync_channel::<Request>(8);
        let (ready, wait) = mpsc::sync_channel(1);
        let actor_pcm = pcm.clone();
        let actor_state = state.clone();
        let quitting = stop.clone();
        let handle = thread::spawn(move || {
            let engine = current().and_then(|_| Engine::new(runtime, source, drawable, actor_pcm));
            let mut engine = match engine {
                Ok(e) => {
                    let _ = ready.send(Ok(()));
                    e
                }
                Err(e) => {
                    let _ = ready.send(Err(e));
                    return;
                }
            };
            while !quitting.load(std::sync::atomic::Ordering::Acquire) {
                match current() {
                    Ok(false) => {
                        engine.pcm.clear();
                        let _ = engine.apply(Command::Pause);
                    }
                    Ok(true) => {}
                    Err(error) => {
                        if let Ok(mut s) = actor_state.lock() {
                            s.status = "error".into();
                            s.error = error;
                        }
                        break;
                    }
                }
                match rx.recv_timeout(Duration::from_millis(75)) {
                    Ok((command, reply)) => {
                        let _ = reply.send(engine.apply(command));
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => break,
                    Err(mpsc::RecvTimeoutError::Timeout) => {}
                }
                let failed = engine.advance().err();
                let mut next = engine.snapshot(name.clone());
                if next.status == "error" || failed.is_some() {
                    next.status = "error".into();
                    next.error = failed.unwrap_or_else(|| engine.failure().into());
                }
                if let Ok(mut s) = actor_state.lock() {
                    *s = next;
                }
            }
        });
        let mut session = Self {
            commands: tx,
            stop,
            handle: Some(handle),
            state,
            pcm,
        };
        match wait.recv_timeout(Duration::from_secs(30)) {
            Ok(Ok(())) => Ok(session),
            Ok(Err(error)) => {
                session.close()?;
                Err(error)
            }
            Err(_) => {
                session
                    .stop
                    .store(true, std::sync::atomic::Ordering::Release);
                Err("Le lecteur vidéo ne répond pas.".into())
            }
        }
    }
    /// Wait for this exact actor's control acknowledgement off the real-time path.
    pub fn command(&self, command: Command) -> Result<(), String> {
        let (tx, rx) = mpsc::sync_channel(1);
        self.commands
            .try_send((command, tx))
            .map_err(|_| "Le lecteur vidéo est occupé ou arrêté.")?;
        rx.recv_timeout(Duration::from_secs(4))
            .map_err(|_| "Le lecteur vidéo ne répond pas.")?
    }
    /// Read a bounded snapshot without waiting for the decoder.
    pub fn snapshot(&self) -> Result<Snapshot, String> {
        self.state
            .lock()
            .map(|s| s.clone())
            .map_err(|_| "État DVD indisponible.".into())
    }
    /// Release libVLC and its callbacks before the host destroys the retained drawable.
    pub fn close(&mut self) -> Result<(), String> {
        self.stop.store(true, std::sync::atomic::Ordering::Release);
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

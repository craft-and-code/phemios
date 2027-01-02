//! Blu-ray folders: one decoder media per clip, joined on the programme's own timeline.
use super::{Command, Disc, Engine, Snapshot, Stats};
use std::ffi::{CStr, CString};

const PLAYING: i32 = 3;
const PAUSED: i32 = 4;
const ENDED: i32 = 6;
const ERROR: i32 = 7;

/// Where playback stands, and what the listener chose for every clip of the programme.
pub(super) struct Folder {
    title: usize,
    clip: usize,
    /// Time in the clip's file, until the decoder confirms one.
    target: i64,
    audio: Option<i32>,
    subtitle: i32,
    /// The listener has not asked for playback, or has paused it.
    held: bool,
    started: bool,
    /// The next clip is taking over without a pause in the programme.
    joining: bool,
}
impl Folder {
    pub(super) fn new(disc: &Disc) -> Self {
        let mut folder = Self {
            title: 0,
            clip: 0,
            target: 0,
            audio: None,
            subtitle: -1,
            held: true,
            started: false,
            joining: false,
        };
        folder.select(disc, disc.longest());
        folder
    }
    /// Stream identifiers belong to one programme, so a new one starts with its own defaults.
    fn select(&mut self, disc: &Disc, title: usize) {
        self.title = title;
        self.audio = disc.programmes[title]
            .audios
            .first()
            .map(|choice| choice.id);
        self.subtitle = -1;
        (self.clip, self.target) = disc.programmes[title].locate(0);
    }
}
impl Engine {
    fn parts(&mut self) -> Result<(&Disc, &mut Folder), String> {
        self.source
            .disc()
            .zip(self.folder.as_mut())
            .ok_or_else(|| "Structure Blu-ray invalide.".into())
    }
    /// Prepare the current clip at its target, and play it unless the listener paused.
    pub(super) fn load(&mut self) -> Result<(), String> {
        let Some(folder) = &self.folder else {
            return Ok(());
        };
        let location = self.source.clip(folder.title, folder.clip)?;
        let clip = self
            .source
            .disc()
            .map(|disc| &disc.programmes[folder.title].clips[folder.clip])
            .ok_or("Structure Blu-ray invalide.")?;
        let seconds = |ms: i64| format!("{}.{:03}", ms / 1000, ms % 1000);
        let mut options = vec![
            format!(":start-time={}", seconds(folder.target)),
            format!(":audio-track-id={}", folder.audio.unwrap_or(-1)),
            format!(":sub-track-id={}", folder.subtitle),
        ];
        if clip.trimmed {
            options.push(format!(
                ":stop-time={}",
                seconds(clip.start + clip.duration)
            ));
        }
        let options = options
            .into_iter()
            .map(CString::new)
            .collect::<Result<Vec<_>, _>>()
            .map_err(|_| "Options Blu-ray invalides.")?;
        // SAFETY: this actor owns every handle. Setting a media stops the previous input and
        // retains the new one, so the previous reference can be released afterwards.
        unsafe {
            let media = (self.api.media_new_location)(self.instance, location.as_ptr());
            if media.is_null() {
                return Err("Ouverture du lecteur vidéo impossible.".into());
            }
            for option in &options {
                (self.api.media_add_option)(media, CStr::as_ptr(option));
            }
            self.pcm.replacing(true);
            (self.api.media_player_set_media)(self.player, media);
            self.pcm.replacing(false);
            if !self.media.is_null() {
                (self.api.media_release)(self.media);
            }
            self.media = media;
            if !folder.held && (self.api.media_player_play)(self.player) != 0 {
                return Err(self.failure().into());
            }
        }
        Ok(())
    }
    /// Continue with the next clip once the decoder has delivered the whole current one.
    pub(super) fn advance(&mut self) -> Result<(), String> {
        let state = self.state();
        let Some((disc, folder)) = self.source.disc().zip(self.folder.as_mut()) else {
            return Ok(());
        };
        if state == PLAYING {
            folder.joining = false;
        }
        let clips = &disc.programmes[folder.title].clips;
        if state != ENDED || folder.held || folder.clip + 1 >= clips.len() {
            return Ok(());
        }
        folder.clip += 1;
        folder.target = clips[folder.clip].start;
        folder.joining = true;
        self.load()
    }
    fn state(&self) -> i32 {
        // SAFETY: the owning actor retains player for this synchronous getter.
        unsafe { (self.api.media_player_get_state)(self.player) }
    }
    /// Move to a programme position, reusing the open clip when it already holds it.
    fn seek(&mut self, position: i64) -> Result<(), String> {
        let state = self.state();
        self.pcm.clear();
        let (disc, folder) = self.parts()?;
        let (clip, time) = disc.programmes[folder.title].locate(position);
        let open = clip == folder.clip && [PLAYING, PAUSED].contains(&state);
        (folder.clip, folder.target) = (clip, time);
        folder.joining = false;
        if !open {
            return self.load();
        }
        // SAFETY: the owning actor retains player.
        unsafe { (self.api.media_player_set_time)(self.player, time) };
        Ok(())
    }
    pub(super) fn apply_folder(&mut self, command: Command) -> Result<(), String> {
        let shown = self.folder_snapshot(String::new());
        let state = self.state();
        match command {
            Command::Play => {
                let (disc, folder) = self.parts()?;
                folder.held = false;
                folder.started = true;
                if [ENDED, ERROR].contains(&state) {
                    // An ended decoder input cannot be resumed: open the programme again.
                    if state == ENDED {
                        (folder.clip, folder.target) = disc.programmes[folder.title].locate(0);
                    }
                    return self.load();
                }
                // SAFETY: this actor serializes all controls and retains player.
                unsafe {
                    (self.api.media_player_set_pause)(self.player, 0);
                    if (self.api.media_player_play)(self.player) != 0 {
                        return Err(self.failure().into());
                    }
                }
            }
            Command::Pause => {
                self.parts()?.1.held = true;
                // SAFETY: as above.
                unsafe { (self.api.media_player_set_pause)(self.player, 1) };
                self.pcm.clear();
            }
            Command::Title { index } if (0..shown.titles).contains(&index) => {
                self.pcm.clear();
                let (disc, folder) = self.parts()?;
                folder.select(disc, index as usize);
                folder.joining = false;
                return self.load();
            }
            Command::Chapter { index } if (0..shown.chapters).contains(&index) => {
                let (disc, folder) = self.parts()?;
                let position = disc.programmes[folder.title].chapters[index as usize];
                return self.seek(position);
            }
            Command::Seek { position_ms } if (0..=shown.duration_ms).contains(&position_ms) => {
                return self.seek(position_ms);
            }
            Command::Audio { id } if shown.audios.iter().any(|c| c.id == id) => {
                self.parts()?.1.audio = Some(id);
                // A clip that is not open yet starts with this choice.
                // SAFETY: as above.
                if [PLAYING, PAUSED].contains(&state)
                    && unsafe { (self.api.audio_set_track)(self.player, id) } != 0
                {
                    return Err("Piste audio indisponible.".into());
                }
            }
            Command::Subtitle { id } if shown.subtitles.iter().any(|c| c.id == id) => {
                self.parts()?.1.subtitle = id;
                // SAFETY: as above.
                if [PLAYING, PAUSED].contains(&state)
                    && unsafe { (self.api.video_set_spu)(self.player, id) } != 0
                {
                    return Err("Sous-titre indisponible.".into());
                }
            }
            _ => return Err("Commande indisponible pour ce programme.".into()),
        }
        Ok(())
    }
    pub(super) fn folder_snapshot(&self, name: String) -> Snapshot {
        let mut shown = Snapshot::unopened(&self.source);
        shown.name = name;
        let Some((disc, folder)) = self.source.disc().zip(self.folder.as_ref()) else {
            return shown;
        };
        let state = self.state();
        let mut stats = Stats::default();
        // SAFETY: getters execute on the owning actor; the stats layout is libVLC 3's.
        let (time, audio) = unsafe {
            if !self.media.is_null() {
                (self.api.media_get_stats)(self.media, &mut stats);
            }
            (
                (self.api.media_player_get_time)(self.player),
                (self.api.audio_get_track)(self.player),
            )
        };
        let time = if time > 0 { time } else { folder.target };
        let programme = &disc.programmes[folder.title];
        shown.describe(disc, folder.title, programme.position(folder.clip, time));
        shown.status = match state {
            ERROR => "error",
            ENDED if folder.clip + 1 == programme.clips.len() => "ended",
            PAUSED => "paused",
            _ if !folder.started => "idle",
            _ if folder.held => "paused",
            PLAYING | ENDED => "playing",
            _ if folder.joining => "playing",
            _ => "connecting",
        }
        .into();
        shown.audio = if audio >= 0 {
            audio
        } else {
            folder.audio.unwrap_or(-1)
        };
        shown.subtitle = folder.subtitle;
        shown.displayed_pictures = stats.displayed_pictures.max(0);
        shown.audio_format = self.pcm.format().ok().flatten();
        shown
    }
    pub(super) fn failure(&self) -> &'static str {
        if self.folder.is_some() {
            "Lecture Blu-ray impossible : fichier illisible ou format non pris en charge."
        } else {
            "Lecture DVD impossible : disque illisible, format ou protection non pris en charge."
        }
    }
}

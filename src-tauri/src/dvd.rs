//! Exact-account DVD admission. Native dialogs/discovery retain all local paths.
use crate::aede::{Aede, blocking, bridge};
use phemios_core::playback::{MediaFormat, MediaSource, Player};
use phemios_core::volumes::Volume;
use phemios_dvd::{Command, Pcm, Session, Snapshot, Source, SourceKind};
use serde::{Deserialize, Serialize};
#[path = "dvd_sources.rs"]
mod sources;
use serde_json::{Value, json};
use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicU64, Ordering},
    },
};
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;
#[derive(Default, Clone)]
pub(crate) struct Dvd(
    Arc<Mutex<Library>>,
    Arc<Mutex<Option<String>>>,
    Arc<Mutex<sources::Catalogue>>,
);
#[derive(Default)]
struct Library {
    pending: Option<(String, String, Source, Option<Volume>)>,
    active: Option<Active>,
}
type Requests = tauri::ipc::Channel<Value>;
/// The main window's listener for input made in the video window.
static LISTENER: Mutex<Option<Requests>> = Mutex::new(None);

/// Register the one main-window listener. Each message names the disc grant it belongs to.
#[tauri::command]
pub(crate) fn dvd_controls(version: u32, channel: Requests) -> Result<(), String> {
    bridge(version)?;
    *LISTENER.lock().map_err(|_| "Lecteur DVD indisponible.")? = Some(channel);
    Ok(())
}

fn forward(token: &str, request: phemios_dvd::controls::Request) {
    let listener = LISTENER.lock().ok().and_then(|listener| listener.clone());
    if let Some(listener) = listener {
        let _ = listener.send(json!({"token":token,"request":request}));
    }
}

fn present(session: &Session, volume: f64) {
    session.present(phemios_dvd::controls::Presentation {
        french: crate::language::french(),
        volume,
    });
}
struct Active {
    output_volume: f64,
    token: String,
    owner: String,
    session: Session,
    revision: Arc<AtomicU64>,
    scope: String,
    volume: Option<Volume>,
    source: Source,
}
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub(crate) enum Action {
    Sources,
    Activate {
        id: String,
    },
    Refresh {
        token: Option<String>,
    },
    Eject {
        token: String,
    },
    Select {
        source_kind: Kind,
    },
    Start {
        token: String,
        device: String,
        policy: String,
        profile: String,
        volume: f64,
    },
    Configure {
        token: String,
        policy: String,
        profile: String,
    },
    Volume {
        token: String,
        value: f64,
    },
    Control {
        token: String,
        command: Command,
    },
    Status {
        token: String,
    },
    Stop {
        token: String,
    },
}
#[derive(Clone, Copy, PartialEq, Eq, Deserialize, Serialize)]
#[serde(rename_all = "snake_case")]
pub(crate) enum Kind {
    Disc,
    Iso,
    Folder,
    Bluray,
}
// Zero is the reader's existing startup admission. Keep it through output reopening so
// the watchdog cannot pause a resumed decoder against the retired audio lease.
fn resume_audio(
    revision: &AtomicU64,
    start: impl FnOnce() -> Result<u64, String>,
) -> Result<(), String> {
    let previous = revision.swap(0, Ordering::AcqRel);
    match start() {
        Ok(next) => {
            revision.store(next, Ordering::Release);
            Ok(())
        }
        Err(error) => {
            revision.store(previous, Ordering::Release);
            Err(error)
        }
    }
}
struct Audio(Pcm);
impl MediaSource for Audio {
    fn sample_rate(&self) -> u32 {
        self.0.format().ok().flatten().map_or(0, |f| f.sample_rate)
    }
    fn read(&mut self, _: &mut [[f64; 2]]) -> Result<usize, String> {
        Err("Utilisez le bus natif DVD.".into())
    }
    fn restart(&mut self) -> Result<(), String> {
        Ok(())
    }
    fn native_format(&self) -> bool {
        true
    }
    fn allow_stereo_downmix(&self) -> bool {
        true
    }
    fn format(&self) -> Result<Option<MediaFormat>, String> {
        self.0
            .format()?
            .map(|f| {
                let layout = phemios_core::playback::ChannelLayout::from_mask(f.channel_mask)
                    .map_err(|e| e.to_string())?;
                Ok(MediaFormat {
                    pcm: phemios_core::playback::PcmFormat::with_layout(f.sample_rate, layout)
                        .map_err(|e| e.to_string())?,
                    epoch: f.epoch,
                })
            })
            .transpose()
    }
    fn minimum_output_bits(&self) -> u16 {
        self.0
            .format()
            .ok()
            .flatten()
            .map_or(24, |f| if f.decoded_bits == 16 { 16 } else { 24 })
    }
    fn ending(&self, expected: MediaFormat) -> Result<bool, String> {
        self.0.ending(expected.epoch)
    }
    fn drained(&mut self, expected: MediaFormat) -> Result<(), String> {
        self.0.drained(expected.epoch)
    }
    fn read_bus(
        &mut self,
        expected: MediaFormat,
        output: &mut [[f64; 8]],
        _: &mut [[f64; 2]],
    ) -> Result<usize, String> {
        self.0.read_epoch(expected.epoch, output)
    }
}
fn runtime(app: &AppHandle) -> Result<PathBuf, String> {
    let resource = app
        .path()
        .resource_dir()
        .map_err(|_| "Ressources DVD indisponibles.")?;
    #[cfg(target_os = "macos")]
    let mut candidates = vec![
        resource.join("dvd/lib/libvlc.dylib"),
        PathBuf::from("/Applications/VLC.app/Contents/MacOS/lib/libvlc.dylib"),
    ];
    #[cfg(all(target_os = "macos", debug_assertions))]
    candidates.insert(
        0,
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("dvd/lib/libvlc.dylib"),
    );
    #[cfg(target_os = "windows")]
    let candidates = vec![
        resource.join("dvd/lib/libvlc.dll"),
        PathBuf::from("C:/Program Files/VideoLAN/VLC/libvlc.dll"),
    ];
    #[cfg(target_os = "linux")]
    let candidates = vec![
        resource.join("dvd/lib/libvlc.so.5"),
        PathBuf::from("/usr/lib/x86_64-linux-gnu/libvlc.so.5"),
        PathBuf::from("/usr/lib/aarch64-linux-gnu/libvlc.so.5"),
        PathBuf::from("/usr/lib64/libvlc.so.5"),
        PathBuf::from("/usr/lib/libvlc.so.5"),
    ];
    candidates
        .into_iter()
        .find(|p| p.is_absolute() && p.is_file())
        .ok_or("Runtime DVD absent. Préparez libVLC ou installez VLC 3 (sans Java).".into())
}
fn reader(app: &AppHandle) -> Result<PathBuf, String> {
    let resources = app
        .path()
        .resource_dir()
        .map_err(|_| "Ressources DVD indisponibles.")?;
    let suffix = if cfg!(target_os = "macos") {
        "dvd/phemios-dvd-reader.app/Contents/MacOS/phemios-dvd-reader"
    } else if cfg!(windows) {
        "dvd/phemios-dvd-reader.exe"
    } else {
        "dvd/phemios-dvd-reader"
    };
    let mut paths = vec![resources.join(suffix)];
    #[cfg(debug_assertions)]
    paths.insert(0, PathBuf::from(env!("CARGO_MANIFEST_DIR")).join(suffix));
    paths
        .into_iter()
        .find(|p| p.is_file())
        .ok_or("Lecteur DVD auxiliaire absent. Reconstruisez Phémios.".into())
}
// The marker never shares the library mutex: the UI loop must remain free while
// a decoder worker asks it to create/destroy a native drawable.
struct Opening<'a> {
    dvd: &'a Dvd,
    token: &'a str,
    published: bool,
}
fn clear_token(dvd: &Dvd, token: &str) -> Result<(), String> {
    let mut slot = dvd.1.lock().map_err(|_| "État DVD indisponible.")?;
    if slot.as_deref() == Some(token) {
        *slot = None;
    }
    Ok(())
}
fn finish_close(dvd: &Dvd, token: &str, retired: Result<(), String>) -> Result<(), String> {
    // The decoder/output retirement was already attempted. A failed cleanup must not
    // leave the UI recursively waiting for a voice that is no longer in the library.
    clear_token(dvd, token).and(retired)
}
impl Drop for Opening<'_> {
    fn drop(&mut self) {
        if !self.published {
            let _ = clear_token(self.dvd, self.token);
        }
    }
}
fn publish_selection(
    dvd: &Dvd,
    stamps: &[crate::cd_accounts::Stamp],
    token: String,
    owner: String,
    source: Source,
    volume: Option<Volume>,
) -> Result<(), String> {
    let mut library = dvd.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
    crate::cd_accounts::admit(stamps, || {
        library.pending = Some((token, owner, source, volume));
        Ok(())
    })
}
fn selection_token() -> Result<String, String> {
    let mut random = [0; 16];
    phemios_core::transfer_random(&mut random)?;
    Ok(random.iter().map(|byte| format!("{byte:02x}")).collect())
}
fn mounted_dvds() -> Result<Vec<(Source, Volume)>, String> {
    Ok(phemios_core::volumes::optical()?
        .into_iter()
        .filter(|volume| {
            volume.kind != "network"
                && matches!(
                    volume.format.to_ascii_lowercase().as_str(),
                    "udf" | "cd9660" | "iso9660"
                )
        })
        .filter_map(|volume| {
            Source::open(&PathBuf::from(&volume.path), SourceKind::Disc)
                .ok()
                .map(|source| (source, volume))
        })
        .collect())
}
fn idle_selection(token: &str, source: &Source) -> Value {
    json!({"token":token,"media":Snapshot::unopened(source)})
}
fn observed_media(
    snapshot: Snapshot,
    output: Option<phemios_core::playback::MediaStatus>,
) -> Result<Value, String> {
    let facts = snapshot
        .audio_format
        .and_then(|format| output?.native_output(format.epoch));
    let mut media = serde_json::to_value(snapshot).map_err(|e| e.to_string())?;
    media["audioOutput"] = facts.unwrap_or(Value::Null);
    Ok(media)
}
fn observed_selection(active: &Active, player: &Player) -> Result<Value, String> {
    let snapshot = active.session.snapshot()?;
    // Another source may own the audio engine while this DVD remains paused.
    let output = player
        .media_status(active.revision.load(Ordering::Acquire), &active.scope)
        .ok();
    Ok(json!({"token":active.token,"media":observed_media(snapshot, output)?}))
}
// Acquire the shared optical registry before routing, so slow CD probes cannot hold up
// controls for unrelated sources. Retain it until DVD ownership is published or refused.
fn start_optical<T>(
    cd: &Mutex<phemios_cd::Library>,
    start: impl FnOnce() -> Result<T, String>,
) -> Result<T, String> {
    let _optical = cd.lock().map_err(|_| "Lecteurs CD indisponibles.")?;
    start()
}
fn cd_reading(state: &Value) -> bool {
    state["source"] == "cd"
        && matches!(
            state["status"].as_str(),
            Some("playing" | "paused" | "connecting")
        )
}
impl Dvd {
    fn eject(
        &self,
        token: &str,
        owner: &str,
        player: &Player,
        request: impl FnOnce(Option<&Volume>) -> Result<(), String>,
    ) -> Result<(), String> {
        let mut library = self.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
        if library
            .pending
            .as_ref()
            .is_some_and(|(t, o, _, _)| t != token || o != owner)
        {
            return Err("La sélection du disque a changé.".into());
        }
        if let Some(active) = library
            .active
            .as_mut()
            .filter(|a| a.token == token && a.owner == owner)
        {
            if matches!(
                active.session.snapshot()?.status.as_str(),
                "playing" | "connecting"
            ) {
                return Err("Mettez le disque en pause avant de l’éjecter.".into());
            }
            if matches!(active.source.kind(), SourceKind::Disc) && active.volume.is_none() {
                return Err("Éjectez ce lecteur depuis votre système d’exploitation.".into());
            }
            active.session.close()?;
            player.stop_media(active.revision.load(Ordering::Acquire), &active.scope)?;
            // Keep the exact source grant retryable if the OS refuses ejection.
            let retained = (
                token.to_owned(),
                owner.to_owned(),
                active.source.clone(),
                active.volume.take(),
            );
            library.active = None;
            library.pending = Some(retained);
            clear_token(self, token)?;
        }
        let volume = library
            .pending
            .as_ref()
            .filter(|(t, o, _, _)| t == token && o == owner)
            .ok_or("La sélection du disque a changé.")?;
        if matches!(volume.2.kind(), SourceKind::Disc) && volume.3.is_none() {
            return Err("Éjectez ce lecteur depuis votre système d’exploitation.".into());
        }
        request(volume.3.as_ref())?;
        library.pending = None;
        Ok(())
    }
    pub(crate) fn token(&self) -> Option<String> {
        self.1.lock().ok()?.clone()
    }
    pub(crate) fn reading(&self) -> bool {
        self.1.lock().map_or(true, |s| s.is_some())
    }
    pub(crate) fn close(&self, token: &str, player: &Player) -> Result<(), String> {
        let mut library = self.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
        if library
            .pending
            .as_ref()
            .is_some_and(|(t, _, _, _)| t == token)
        {
            library.pending = None;
        }
        let retired = if library.active.as_ref().is_some_and(|a| a.token == token)
            && let Some(mut active) = library.active.take()
        {
            let closed = active.session.close();
            let audio = player.stop_media(active.revision.load(Ordering::Acquire), &active.scope);
            closed.and(audio)
        } else {
            Ok(())
        };
        finish_close(self, token, retired)
    }
}
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn dvd(
    version: u32,
    source: String,
    session: String,
    action: Action,
    app: AppHandle,
    state: State<'_, Aede>,
    dvd: State<'_, Dvd>,
    player: State<'_, Arc<Player>>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
    cd: State<'_, crate::cd::Cd>,
) -> Result<Value, String> {
    bridge(version)?;
    let cd = cd.0.clone();
    let dvd = dvd.inner().clone();
    let player = player.inner().clone();
    // Exact retired tokens can clean up, but cannot control or observe a successor.
    if let Action::Stop { token } = action {
        return blocking(move || dvd.close(&token, &player).map(|_| Value::Null)).await;
    }
    let owner = format!("{source}:{session}");
    let origin = crate::aede::source(Some(&source))?;
    let client = crate::aede::client(state.owner(origin))?;
    let held = state.owner(origin).session.clone();
    let generation = state.owner(origin).generation.clone();
    let stamps = crate::cd_accounts::capture([
        (state.local.session.clone(), state.local.generation.clone()),
        (
            state.server.session.clone(),
            state.server.generation.clone(),
        ),
    ])?;
    let publication = stamps.clone();
    let permission = crate::cd_accounts::permission(stamps.clone());
    let routing = hq.routing.clone();
    let controller = hq.controller.clone();
    blocking(move || {
        let current = move || { crate::sessions::with_current(&held, &generation, &session, &client, || Ok(()))?; crate::cd_accounts::admit(&stamps, || Ok(())) };
        current()?;
        match action {
            Action::Sources => {
                permission()?;
                let drives = cd.lock().map_err(|_| "Lecteurs CD indisponibles.")?.snapshot().to_vec();
                let mounted = mounted_dvds()?;
                current()?;
                let mut catalogue = dvd.2.lock().map_err(|_| "Sources DVD indisponibles.")?;
                crate::cd_accounts::admit(&publication, || catalogue.refresh(&owner, &drives, mounted))
            }
            Action::Activate { id } => {
                permission()?;
                let entry = dvd.2.lock().map_err(|_| "Sources DVD indisponibles.")?.get(&owner, &id)?;
                let selected = entry.source.ok_or("Aucun DVD vidéo dans ce lecteur.")?;
                let selected = Source::open(selected.path(), selected.kind())?;
                if matches!(selected.kind(), SourceKind::Disc) && !mounted_dvds()?.iter().any(|(source, volume)| source.path() == selected.path() && volume.device_identity() == entry.volume.as_ref().and_then(Volume::device_identity)) {
                    return Err("Le DVD a changé ; actualisez les sources.".into());
                }
                current()?;
                let token = selection_token()?;
                let result = idle_selection(&token, &selected);
                publish_selection(&dvd, &publication, token, owner, selected, entry.volume)?;
                Ok(result)
            }
            Action::Select { source_kind } => {
                permission()?; runtime(&app)?; reader(&app)?;
                let mut mounted = if matches!(source_kind,Kind::Disc) { mounted_dvds()? } else { Vec::new() };
                let path = if mounted.len()==1 { PathBuf::from(&mounted[0].1.path) } else {
                    let file = match source_kind {
                        Kind::Iso => app.dialog().file().set_title(crate::language::text("Ouvrir une image ISO de DVD", "Open a DVD ISO image")).add_filter("DVD ISO", &["iso"]).blocking_pick_file(),
                        Kind::Disc => app.dialog().file().set_title(crate::language::text("Sélectionner le DVD monté", "Select the mounted DVD")).blocking_pick_folder(),
                        Kind::Folder => app.dialog().file().set_title(crate::language::text("Ouvrir un dossier VIDEO_TS", "Open a VIDEO_TS folder")).blocking_pick_folder(),
                        Kind::Bluray => app.dialog().file().set_title(crate::language::text("Ouvrir un dossier Blu-ray (BDMV)", "Open a Blu-ray folder (BDMV)")).blocking_pick_folder(),
                    };
                    let Some(file) = file else { return Ok(Value::Null); };
                    file.into_path().map_err(|_| "Source DVD invalide.")?
                };
                let kind = match source_kind { Kind::Disc => SourceKind::Disc, Kind::Iso => SourceKind::Iso, Kind::Folder => SourceKind::Folder, Kind::Bluray => SourceKind::Bluray };
                let selected = Source::open(&path, kind)?; current()?;
                let token=selection_token()?;
                let volume = if matches!(source_kind, Kind::Disc) {
                    mounted.iter().position(|(source, _)| source.path() == selected.path()).map(|index| mounted.swap_remove(index).1)
                } else { None };
                let source_id = {
                    let mut catalogue = dvd.2.lock().map_err(|_| "Sources DVD indisponibles.")?;
                    crate::cd_accounts::admit(&publication, || catalogue.remember(&owner, selected.clone(), volume.clone()))?
                };
                let result = json!({"token":token,"name":selected.name,"sourceId":source_id});
                publish_selection(&dvd,&publication,token,owner,selected,volume)?;
                Ok(result)
            }
            Action::Refresh { token } => {
                permission()?;
                let _route = routing.lock().map_err(|_| "État audio indisponible.")?;
                current()?;
                let state = player.snapshot()?;
                if cd_reading(&state) { return Err("Arrêtez la lecture du disque pour actualiser les lecteurs.".into()); }
                let mut library = dvd.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
                if library.pending.as_ref().is_some_and(|(t,o,_,_)| o != &owner || token.as_ref() != Some(t)) { return Err("La sélection du disque a changé.".into()); }
                let retained = library.pending.as_ref().map(|(_,_,s,v)| (s.clone(),v.clone())).or_else(|| library.active.as_ref().map(|a| (a.source.clone(),a.volume.clone())));
                if let Some(active) = library.active.as_mut() {
                    if active.owner != owner || token.as_ref() != Some(&active.token) { return Err("La sélection du disque a changé.".into()); }
                    if matches!(active.session.snapshot()?.status.as_str(), "playing" | "paused" | "connecting") { return Err("Arrêtez la lecture du disque pour actualiser les lecteurs.".into()); }
                    active.session.close()?;
                    player.stop_media(active.revision.load(Ordering::Acquire), &active.scope)?;
                    clear_token(&dvd, &active.token)?;
                    library.active = None;
                }
                let mut mounted = mounted_dvds()?;
                current()?;
                let choice = retained.and_then(|(source, volume)| {
                    if !matches!(source.kind(), SourceKind::Disc) { Source::open(source.path(),source.kind()).ok().map(|source| (source,volume)) }
                    else { mounted.iter().position(|(s,v)| s.path() == source.path() && v.device_identity() == volume.as_ref().and_then(Volume::device_identity)).map(|index| { let (s,v) = mounted.remove(index); (s,Some(v)) }) }
                }).or_else(|| if token.is_none() && mounted.len() == 1 { let (s,v) = mounted.remove(0); Some((s,Some(v))) } else {None});
                let Some((selected, volume)) = choice else {library.pending = None; return Ok(Value::Null);};
                let token = selection_token()?;
                let result = idle_selection(&token, &selected);
                crate::cd_accounts::admit(&publication, || {
                    library.pending = Some((token,owner,selected,volume)); Ok(())
                })?;
                Ok(result)
            }
            Action::Eject { token } => {
                permission()?;
                let _route = routing.lock().map_err(|_| "État audio indisponible.")?;
                current()?;
                if cd_reading(&player.snapshot()?) { return Err("Arrêtez la lecture du CD avant d’éjecter le DVD.".into()); }
                let retired = {
                    let library = dvd.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
                    library.pending.as_ref().filter(|(t,o,_,_)| t == &token && o == &owner).map(|(_,_,s,_)| s.path().to_owned())
                        .or_else(|| library.active.as_ref().filter(|a| a.token == token && a.owner == owner).map(|a| a.source.path().to_owned()))
                };
                dvd.eject(&token, &owner, &player, |volume| {
                    current()?;
                    volume.map_or(Ok(()), |volume| volume.eject(&current))
                })?;
                if let Some(path) = retired { dvd.2.lock().map_err(|_| "Sources DVD indisponibles.")?.forget(&owner, &path); }
                Ok(Value::Null)
            }
            Action::Start { token, device, policy, profile, volume } => {
                permission()?;
                if !matches!(policy.as_str(), "dsp" | "without-effects") || device.starts_with('@') || !volume.is_finite() || !(0. ..=1.).contains(&volume) {
                    return Err("Les DVD et les Blu-ray nécessitent une sortie PCM ; les modes bit-perfect et DoP restent réservés aux sources originales compatibles.".into());
                }
                start_optical(&cd, || {
                let _route = routing.lock().map_err(|_| "État audio indisponible.")?;
                current()?;
                let mut library = dvd.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
                if library.active.as_ref().is_some_and(|a| a.token == token && a.owner == owner) {
                    let active = library.active.as_mut().ok_or("Lecteur DVD indisponible.")?;
                    active.output_volume = volume; present(&active.session, volume);
                    let pcm = active.session.pcm.clone(); let owner = active.scope.clone();
                    resume_audio(&active.revision, || {
                        player.halt()?; controller.halt()?;
                        active.session.command(Command::Play)?;
                        let media = player.start_native_media_source(owner, device, policy, profile, || Ok(()), move || Ok(Box::new(Audio(pcm.clone()))), current)?;
                        player.media_volume(media.revision, &active.scope, volume)?;
                        Ok(media.revision)
                    })?;
                    return observed_selection(active, &player);
                }
                if !library.pending.as_ref().is_some_and(|(t,o,_,_)| t == &token && o == &owner) { return Err("La sélection du disque a changé.".into()); }
                let runtime = runtime(&app)?;
                let (_, _, selected, eject_volume) = library.pending.take().ok_or("Sélection DVD absente.")?;
                if let Some(mut previous) = library.active.take() {
                    previous.session.close()?; player.stop_media(previous.revision.load(Ordering::Acquire), &previous.scope)?;

                }
                *dvd.1.lock().map_err(|_| "État DVD indisponible.")?=Some(token.clone());
                let mut opening=Opening {dvd:&dvd,token:&token,published:false};
                let program=reader(&app)?;
                let revision = Arc::new(AtomicU64::new(0)); let watched = revision.clone();
                let scope = format!("dvd:{token}"); let watched_scope = scope.clone(); let native = player.clone();
                let current = Arc::new(current); let watch = current.clone();
                let source = selected.clone();
                let opened = Session::spawn(program,runtime, selected, move || {
                    watch()?;
                    let revision = watched.load(Ordering::Acquire);
                    if revision == 0 { return Ok(true); }
                    let output = native.media_status(revision, &watched_scope)?;
                    if !output.error.is_empty() { return Err(output.error); }
                    let snapshot=native.snapshot()?;
                    Ok(output.revision==revision && !(output.suspended && matches!(snapshot["status"].as_str(),Some("playing"|"connecting"))))
                }, { let token = token.clone(); move |request| forward(&token, request) });
                let mut session = match opened { Ok(session) => session, Err(error) => { return Err(error); } };
                let pcm = session.pcm.clone();
                let output = (|| {
                    player.halt()?; controller.halt()?;
                    session.command(Command::Play)?;
                    let output = player.start_native_media_source(scope.clone(), device, policy, profile, || Ok(()), move || Ok(Box::new(Audio(pcm.clone()))), move || current())?;
                    revision.store(output.revision, Ordering::Release); player.media_volume(output.revision, &scope, volume)?;
                    Ok::<_, String>(())
                })();
                if let Err(error) = output { let _ = session.close(); let _ = player.stop_media(revision.load(Ordering::Acquire), &scope);  return Err(error); }
                present(&session, volume);
                let snapshot = session.snapshot()?;
                let output = player.media_status(revision.load(Ordering::Acquire), &scope).ok();
                let value = json!({"token":token,"media":observed_media(snapshot, output)?});
                library.active = Some(Active { output_volume: volume, token: token.clone(), owner, session, revision, scope, volume: eject_volume, source });
                opening.published=true;
                Ok(value)
                })
            }
            Action::Configure { token, policy, profile } => {
                current()?;
                let library = dvd.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
                let active = library.active.as_ref().filter(|a| a.token == token && a.owner == owner).ok_or("La lecture du disque a changé.")?;
                let revision = active.revision.load(Ordering::Acquire);
                player.media_profile(revision, &active.scope, &profile, &policy)?;
                Ok(Value::Null)
            }
            Action::Volume { token, value } => {
                current()?;
                let mut library=dvd.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
                let active=library.active.as_mut().filter(|a|a.token==token && a.owner==owner).ok_or("La lecture du disque a changé.")?;
                player.media_volume(active.revision.load(Ordering::Acquire),&active.scope,value)?;
                active.output_volume = value;
                present(&active.session, value);
                Ok(Value::Null)
            }
            Action::Control { token, command } => {
                let _route = routing.lock().map_err(|_| "État audio indisponible.")?; current()?;
                let library = dvd.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
                let active=library.active.as_ref().filter(|a|a.token==token && a.owner==owner);
                if matches!(command,Command::Pause) && active.is_none_or(|a| a.session.closed()) { return Ok(Value::Null); }
                let active=active.ok_or("La lecture du disque a changé.")?;
                if matches!(command, Command::Play) { return Err("Utilisez la reprise DVD avec sa sortie audio.".into()); }
                active.session.command(command.clone())?;
                if matches!(command, Command::Pause) { player.stop_media(active.revision.load(Ordering::Acquire), &active.scope)?; }
                observed_selection(active, &player)
            }
            Action::Status { token } => {
                let library = dvd.0.lock().map_err(|_| "Lecteur DVD indisponible.")?;
                let active = library.active.as_ref().filter(|a| a.token == token && a.owner == owner);
                if let Some(active) = active.filter(|a| a.session.closed()) { let error=active.session.snapshot()?.error;drop(library);dvd.close(&token,&player)?;return if error.is_empty() { Ok(Value::Null) } else { Err(error) }; }
                if active.is_none() && let Some((t,_,source,_)) = library.pending.as_ref().filter(|(t,o,_,_)| t == &token && o == &owner) {
                    return Ok(idle_selection(t, source));
                }
                // The interface language can change while a disc is open.
                if let Some(active) = active { present(&active.session, active.output_volume); }
                Ok(active.map(|a| observed_selection(a, &player)).transpose()?.unwrap_or(Value::Null))
            }
            Action::Stop { .. } => Err("Commande DVD invalide.".into()),
        }
    }).await
}

#[cfg(test)]
#[path = "dvd_tests.rs"]
mod tests;

//! Main-window-only sharing; capture/route APIs stay outside the native audio actor.
#[path = "presentation_pcm.rs"]
mod pcm;
use phemios_core::presentation_server::{
    DeliveryReport, PresentationDelivery, PresentationServer, ResourceGets,
};
use serde_json::{Value, json};
use std::{
    ffi::{CStr, CString, c_char, c_void},
    net::{Ipv4Addr, SocketAddrV4, UdpSocket},
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
    thread::JoinHandle,
    time::{Duration, Instant},
};
use tauri::{Manager, State, ipc::Channel};
unsafe extern "C" {
    fn phemios_presentation_available() -> bool;
    fn phemios_presentation_independent_available() -> bool;
    fn phemios_presentation_start_pcm(
        id: u64,
        window: *mut c_void,
        source_window: *mut c_void,
        url: *const c_char,
        audio_only: bool,
        playback_only: bool,
        airplay_aac: bool,
        context: *mut c_void,
        reply: extern "C" fn(*mut c_void, *const c_char),
        pcm_context: *mut c_void,
        read: extern "C" fn(
            *mut c_void,
            *mut i32,
            usize,
            *mut pcm::Info,
            *mut c_char,
            usize,
        ) -> bool,
        release: extern "C" fn(*mut c_void),
    ) -> bool;
    fn phemios_presentation_start_cast_pcm(
        id: u64,
        window: *mut c_void,
        source_window: *mut c_void,
        url: *const c_char,
        audio_only: bool,
        playback_only: bool,
        context: *mut c_void,
        reply: extern "C" fn(*mut c_void, *const c_char),
        pcm_context: *mut c_void,
        read: extern "C" fn(
            *mut c_void,
            *mut i32,
            usize,
            *mut pcm::Info,
            *mut c_char,
            usize,
        ) -> bool,
        release: extern "C" fn(*mut c_void),
    ) -> bool;
    fn phemios_presentation_stop(id: u64);
    fn phemios_presentation_remote_audio(id: u64);
    fn phemios_presentation_read(id: u64, name: *const c_char, length: *mut usize) -> *mut u8;
    fn phemios_presentation_free(bytes: *mut c_void);
    fn phemios_presentation_state(id: u64) -> *mut c_char;
    fn phemios_presentation_airplay(id: u64, x: f64, y: f64) -> bool;
}
#[derive(serde::Deserialize)]
pub(crate) struct RouteAnchor {
    x: f64,
    y: f64,
}
fn route_anchor(anchor: Option<RouteAnchor>) -> Result<RouteAnchor, String> {
    let anchor = anchor.unwrap_or(RouteAnchor { x: 0.5, y: 0.5 });
    if !anchor.x.is_finite()
        || !anchor.y.is_finite()
        || !(0.0..=1.0).contains(&anchor.x)
        || !(0.0..=1.0).contains(&anchor.y)
    {
        return Err("Position du sélecteur AirPlay invalide.".into());
    }
    Ok(anchor)
}
fn share_content(
    airplay: bool,
    audio_only: Option<bool>,
    playback_only: Option<bool>,
) -> Result<(bool, bool), String> {
    let audio = audio_only.unwrap_or(false);
    let playback = playback_only.unwrap_or(false);
    if (audio && playback) || (!airplay && audio) {
        return Err("Contenu de partage incompatible avec le récepteur.".into());
    }
    Ok((audio, playback))
}
pub(crate) fn television_label(key: &str) -> Result<String, String> {
    if key.len() != 32 || !key.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err("Identité de l’affichage TV invalide.".into());
    }
    Ok(format!("television-{key}"))
}
#[tauri::command]
pub(crate) fn presentation_view_close(
    version: u32,
    view_id: String,
    window: tauri::Window,
) -> Result<(), String> {
    admit(version, &window)?;
    let label = television_label(&view_id)?;
    if let Some(view) = window.app_handle().get_webview_window(&label) {
        view.destroy().map_err(|error| error.to_string())?;
    }
    Ok(())
}
#[derive(Default, serde::Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub(crate) struct CaptureSelection {
    #[serde(default)]
    audio_only: bool,
    #[serde(default)]
    playback_only: bool,
    view_id: Option<String>,
    #[serde(default)]
    airplay_aac: bool,
}
#[derive(Default)]
pub(crate) struct Sharing {
    next: AtomicU64,
    session: Mutex<Option<Session>>,
}
struct Session {
    pcm: Option<Arc<pcm::Input>>,
    id: u64,
    airplay: bool,
    direct_airplay: Option<crate::airplay_routes::Ready>,
    bind: Ipv4Addr,
    server: Option<PresentationServer>,
    delivery: Arc<PresentationDelivery>,
    cancelled: Arc<AtomicBool>,
    retiring: Arc<AtomicBool>,
    started: Arc<AtomicBool>,
    worker: Option<JoinHandle<()>>,
    result: Arc<Mutex<Option<Result<(), String>>>>,
    seen: Arc<Mutex<Instant>>,
}
impl Session {
    fn has_work(&self) -> bool {
        !self.cancelled.load(Ordering::Acquire)
            || self.retiring.load(Ordering::Acquire)
            || self.worker.as_ref().is_some_and(|w| !w.is_finished())
    }
}
/// Retain native start admission until the blocking retirement task has released its resources.
struct Retirement(Arc<AtomicBool>);
impl Drop for Retirement {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}
impl Drop for Session {
    fn drop(&mut self) {
        self.cancelled.store(true, Ordering::Release);
        if let Some(pcm) = &self.pcm {
            pcm.close();
        }
        // SAFETY: retirement is ID-bound; the native bridge dispatches Cocoa work to its main queue.
        unsafe { phemios_presentation_stop(self.id) };
    }
}
fn lease(
    id: u64,
    seen: Arc<Mutex<Instant>>,
    cancelled: Arc<AtomicBool>,
    owner: Option<crate::airplay_routes::Owner>,
    pcm: Option<Arc<pcm::Input>>,
) {
    std::thread::spawn(move || {
        while !cancelled.load(Ordering::Acquire) {
            std::thread::sleep(Duration::from_millis(500));
            let expired = seen
                .lock()
                .map(|seen| seen.elapsed() >= Duration::from_secs(30))
                .unwrap_or(true);
            if expired || owner.as_ref().is_some_and(|owner| owner.check().is_err()) {
                cancelled.store(true, Ordering::Release);
                if let Some(input) = &pcm {
                    input.close();
                }
                // SAFETY: a renderer that no longer renews this exact ID loses only its own capture.
                unsafe { phemios_presentation_stop(id) };
                break;
            }
        }
    });
}
pub(crate) fn available() -> bool {
    // SAFETY: this native query reads the platform version without retaining pointers.
    unsafe { phemios_presentation_available() }
}
pub(crate) fn independent_available() -> bool {
    // SAFETY: this SDK availability query retains no pointers or state.
    unsafe { phemios_presentation_independent_available() }
}
fn admit(version: u32, window: &tauri::Window) -> Result<(), String> {
    crate::aede::bridge(version)?;
    if window.label() != "main" || !available() {
        return Err("Partage de présentation indisponible.".into());
    }
    Ok(())
}
fn private(ip: Ipv4Addr) -> bool {
    ip.is_private() || ip.is_link_local() || ip.is_loopback()
}
pub(super) fn endpoint(value: &str) -> Result<SocketAddrV4, String> {
    let peer = value
        .parse::<SocketAddrV4>()
        .map_err(|_| "Adresse Chromecast invalide.")?;
    if !private(*peer.ip()) || peer.port() == 0 {
        return Err("Adresse Chromecast invalide.".into());
    }
    Ok(peer)
}
pub(super) fn interface(peer: Option<SocketAddrV4>) -> Result<Ipv4Addr, String> {
    let socket = UdpSocket::bind((Ipv4Addr::UNSPECIFIED, 0)).map_err(|e| e.to_string())?;
    // UDP connect selects a local route; it sends no probe to this multicast/default peer.
    socket
        .connect(peer.unwrap_or(SocketAddrV4::new(Ipv4Addr::new(224, 0, 0, 251), 5353)))
        .map_err(|e| e.to_string())?;
    let std::net::SocketAddr::V4(local) = socket.local_addr().map_err(|e| e.to_string())? else {
        return Err("Réseau IPv4 local indisponible.".into());
    };
    if !private(*local.ip()) {
        return Err("Connectez le Mac et le téléviseur au même réseau local.".into());
    }
    Ok(*local.ip())
}
#[tauri::command]
pub(crate) async fn presentation_devices(
    version: u32,
    window: tauri::Window,
) -> Result<Value, String> {
    admit(version, &window)?;
    tauri::async_runtime::spawn_blocking(|| {
        let bind = interface(None)?;
        let devices = aede_devices::discover_cast(bind)?;
        Ok(json!({"items":devices.into_iter().map(|device|json!({"name":device.name,"endpoint":device.location})).collect::<Vec<_>>()}))
    }).await.map_err(|e| e.to_string())?
}
#[tauri::command]
pub(crate) async fn presentation_inspect(
    version: u32,
    device: String,
    window: tauri::Window,
) -> Result<String, String> {
    admit(version, &window)?;
    let peer = endpoint(&device)?;
    tauri::async_runtime::spawn_blocking(move || {
        aede_devices::inspect_cast_certificate(interface(Some(peer))?, &device)
    })
    .await
    .map_err(|e| e.to_string())?
}
extern "C" fn prepared(context: *mut c_void, response: *const c_char) {
    // SAFETY: the native owner returns the box exactly once, even on cancellation/error.
    let channel = unsafe { Box::from_raw(context.cast::<Channel<Value>>()) };
    let value = if response.is_null() {
        None
    } else {
        // SAFETY: the native reply remains a valid UTF-8 C string for this synchronous callback.
        serde_json::from_slice(unsafe { CStr::from_ptr(response) }.to_bytes()).ok()
    };
    let _ = channel.send(value.unwrap_or_else(|| json!({"error":"Réponse de capture invalide."})));
}
fn resource(id: u64, name: &str) -> Option<Vec<u8>> {
    let name = CString::new(name).ok()?;
    let mut length = 0;
    // SAFETY: the provider copies one immutable resource under its lock; the returned allocation is owned by this call.
    let data = unsafe { phemios_presentation_read(id, name.as_ptr(), &mut length) };
    if data.is_null() {
        return None;
    }
    let result = if length <= 8 * 1024 * 1024 {
        // SAFETY: the paired native allocation contains exactly `length` initialized bytes.
        Some(unsafe { std::slice::from_raw_parts(data, length) }.to_vec())
    } else {
        None
    };
    // SAFETY: release the allocation exactly once with its matching allocator.
    unsafe { phemios_presentation_free(data.cast()) };
    result
}
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) fn presentation_start(
    version: u32,
    airplay: bool,
    device: Option<String>,
    capture: Option<CaptureSelection>,
    result: Channel<Value>,
    state: State<'_, Sharing>,
    aede: State<'_, crate::aede::Aede>,
    routing: State<'_, Arc<crate::airplay_routes::Routing>>,
    player: State<'_, Arc<phemios_core::playback::Player>>,
    window: tauri::Window,
) -> Result<u64, String> {
    admit(version, &window)?;
    let mut active = state.session.lock().map_err(|_| "Partage indisponible.")?;
    if let Some(old) = active.as_ref()
        && old.has_work()
    {
        return Err("Arrêtez le partage en cours avant d’en lancer un autre.".into());
    }
    active.take();
    let capture = capture.unwrap_or_default();
    if capture.airplay_aac && !airplay {
        return Err("Le mode AAC est réservé au partage AirPlay.".into());
    }
    let (audio_only, playback_only) = share_content(
        airplay,
        Some(capture.audio_only),
        Some(capture.playback_only),
    )?;
    let direct_airplay = if airplay {
        device
            .as_deref()
            .map(|endpoint| routing.ready(endpoint, &aede, &player))
            .transpose()?
    } else {
        None
    };
    let peer = device.as_deref().map(endpoint).transpose()?;
    let bind = interface(peer)?;
    let id = state.next.fetch_add(1, Ordering::Relaxed) + 1;
    let resource: phemios_core::presentation_server::Resource =
        Arc::new(move |name| resource(id, name));
    let server = if airplay {
        PresentationServer::start_airplay(bind, resource)
    } else {
        PresentationServer::start(bind, resource)
    }?;
    let delivery = server.delivery();
    let url = CString::new(server.url()).map_err(|e| e.to_string())?;
    let native_window = window.ns_window().map_err(|e| e.to_string())?;
    let source_window = if playback_only {
        let label = television_label(
            capture
                .view_id
                .as_deref()
                .ok_or("Identité de l’affichage TV manquante.")?,
        )?;
        window
            .app_handle()
            .get_webview_window(&label)
            .ok_or("L’affichage TV de la vue Lecture n’est pas ouvert.")?
            .ns_window()
            .map_err(|e| e.to_string())?
    } else {
        native_window
    };
    let pcm = Some(pcm::Input::begin(
        &aede,
        player.inner().clone(),
        if airplay {
            phemios_core::airplay_pcm::Target::AirPlay
        } else {
            phemios_core::airplay_pcm::Target::Chromecast
        },
        direct_airplay.as_ref().map(|ready| &ready.owner),
    )?);
    let pcm_context = pcm
        .as_ref()
        .map(|p| Box::into_raw(Box::new(p.clone())).cast())
        .unwrap_or(std::ptr::null_mut());
    let context = Box::into_raw(Box::new(result));
    // SAFETY: the main-thread bridge reads the window/URL synchronously. It takes the callback box only on true and returns it once.
    let accepted = unsafe {
        if airplay {
            phemios_presentation_start_pcm(
                id,
                native_window,
                source_window,
                url.as_ptr(),
                audio_only,
                playback_only,
                capture.airplay_aac,
                context.cast(),
                prepared,
                pcm_context,
                pcm::read,
                pcm::release,
            )
        } else {
            phemios_presentation_start_cast_pcm(
                id,
                native_window,
                source_window,
                url.as_ptr(),
                audio_only,
                playback_only,
                context.cast(),
                prepared,
                pcm_context,
                pcm::read,
                pcm::release,
            )
        }
    };
    if !accepted {
        if !pcm_context.is_null() {
            pcm::release(pcm_context);
        }
        unsafe {
            drop(Box::from_raw(context));
        }
        return Err("Impossible de démarrer le partage de la fenêtre.".into());
    }
    *active = Some(Session {
        pcm,
        id,
        airplay,
        direct_airplay,
        bind,
        server: Some(server),
        delivery,
        cancelled: Arc::new(AtomicBool::new(false)),
        retiring: Arc::new(AtomicBool::new(false)),
        started: Arc::new(AtomicBool::new(false)),
        worker: None,
        result: Arc::new(Mutex::new(None)),
        seen: Arc::new(Mutex::new(Instant::now())),
    });
    if let Some(session) = active.as_ref() {
        lease(
            id,
            session.seen.clone(),
            session.cancelled.clone(),
            session
                .direct_airplay
                .as_ref()
                .map(|ready| ready.owner.clone()),
            session.pcm.clone(),
        );
    }
    Ok(id)
}
#[tauri::command]
pub(crate) fn presentation_connect(
    version: u32,
    id: u64,
    device: Option<String>,
    pin: Option<String>,
    replace: bool,
    anchor: Option<RouteAnchor>,
    state: State<'_, Sharing>,
    window: tauri::Window,
) -> Result<(), String> {
    admit(version, &window)?;
    let mut active = state.session.lock().map_err(|_| "Partage indisponible.")?;
    let session = active
        .as_mut()
        .filter(|s| s.id == id && !s.cancelled.load(Ordering::Acquire))
        .ok_or("Partage expiré.")?;
    if session.airplay && session.direct_airplay.is_none() {
        let anchor = route_anchor(anchor)?;
        // SAFETY: only the admitted live owner can present its own AVPlayer route picker on the main thread.
        return if unsafe { phemios_presentation_airplay(id, anchor.x, anchor.y) } {
            Ok(())
        } else {
            Err("Sélecteur AirPlay indisponible.".into())
        };
    }
    if session.worker.is_some() {
        return Err("Connexion déjà demandée.".into());
    }
    if let Some(ready) = session.direct_airplay.as_ref() {
        ready.owner.check()?;
        if device.as_deref() != Some(ready.receiver.endpoint.as_str()) || replace || pin.is_some() {
            return Err("La sélection AirPlay ne correspond pas au partage préparé.".into());
        }
        let device = ready.receiver.endpoint.clone();
        let credentials = ready.credentials.clone();
        let url = session
            .server
            .as_ref()
            .ok_or("Partage expiré.")?
            .url()
            .to_owned();
        let bind = session.bind;
        let cancelled = session.cancelled.clone();
        let started = session.started.clone();
        let delivery = session.delivery.clone();
        let result = session.result.clone();
        session.worker = Some(std::thread::Builder::new().name("airplay-sender".into()).spawn(move || {
            let attempted = Instant::now();
            let mut report = aede_devices::airplay::LiveReport::default();
            let outcome = aede_devices::airplay::play_hls(bind,&device,&url,&credentials,cancelled,started.clone(),&mut report);
            phemios_core::diagnostics::ipc("airplay_presentation",if outcome.is_ok(){"ok"}else{"error"},attempted.elapsed().as_millis().min(u128::from(u64::MAX)) as u64);
            let http = delivery.snapshot();
            let outcome = outcome.map_err(|error| {
                let profile = report.profile.unwrap_or("non établi");
                format!(
                    "AirPlay : {error} · Prêt : {}. Arrêt confirmé : {}.\n\
                     HTTP GET (demandés/envoyés) : index {}/{}, initialisation {}/{}, fragments {}/{}. Erreurs réseau {}.\n\
                     HTTP : HEAD {}, ressources indisponibles (404) {}, requêtes refusées {}, GET avec Range {}.\n\
                     Profil AirPlay : {profile}. États reçus : {}.",
                    report.started,
                    report.stop_confirmed,
                    http.index.requested,
                    http.index.sent,
                    http.init.requested,
                    http.init.sent,
                    http.fragments.requested,
                    http.fragments.sent,
                    http.io_errors,
                    http.head,
                    http.missing,
                    http.rejected,
                    http.range_requests,
                    report.status_reads,
                )
            });
            if let Ok(mut held) = result.lock() { *held = Some(outcome); }
        }).map_err(|_|"Impossible de démarrer le contrôleur AirPlay.")?);
        return Ok(());
    }
    let device = device.ok_or("Choisissez un téléviseur.")?;
    endpoint(&device)?;
    let pin = pin
        .filter(|pin| pin.len() == 64 && pin.bytes().all(|b| b.is_ascii_hexdigit()))
        .ok_or("Vérifiez le téléviseur Chromecast avant la connexion.")?;
    let url = session
        .server
        .as_ref()
        .ok_or("Partage expiré.")?
        .url()
        .to_owned();
    let delivery = session.delivery.clone();
    let bind = session.bind;
    let cancelled = session.cancelled.clone();
    let started = session.started.clone();
    let result = session.result.clone();
    session.worker = Some(std::thread::spawn(move || {
        let attempted = Instant::now();
        let mut receiver = aede_devices::CastLiveReport::default();
        let outcome = aede_devices::cast_hls_controlled_with_report(
            aede_devices::CastOptions {
                bind,
                device,
                protocol: aede_devices::DeviceProtocol::Googlecast,
                certificate_sha256: Some(pin),
                replace,
                port: None,
                volume: None,
            },
            url,
            cancelled,
            started.clone(),
            &mut receiver,
        );
        let report = delivery.snapshot();
        let played = started.load(Ordering::Acquire);
        phemios_core::diagnostics::cast_finished(
            attempted.elapsed(),
            played,
            replace,
            outcome.is_err(),
            &report,
            &receiver,
        );
        let outcome = outcome.map_err(|error| cast_failure(&error, &report, replace, played));
        if let Ok(mut held) = result.lock() {
            *held = Some(outcome);
        }
    }));
    Ok(())
}
fn cast_failure(error: &str, report: &DeliveryReport, replace: bool, played: bool) -> String {
    let detail = if error.starts_with("Google Cast already has an application session") {
        if replace {
            "Remplacement demandé à cette tentative : oui. Le remplacement a bien été reçu ; ce refus est inattendu pour cette tentative."
        } else {
            "Remplacement demandé à cette tentative : non. Une session Cast est déjà ouverte sur ce téléviseur. Pour la remplacer, cochez « Remplacer une lecture déjà présente sur ce téléviseur », puis relancez le partage."
        }
    } else if played {
        "La TV avait confirmé le démarrage de la lecture."
    } else if report.fragments.sent > 0 {
        "Phémios a envoyé des fragments vidéo. La TV n’a pas confirmé leur lecture."
    } else if report.fragments.requested > 0 {
        "La TV a demandé des fragments. Aucun envoi de fragment n’a abouti."
    } else if report.init.sent > 0 {
        "Phémios a envoyé le fichier d’initialisation. Le Mac n’a reçu aucune demande GET pour un fragment."
    } else if report.init.requested > 0 {
        "La TV a demandé le fichier d’initialisation. Son envoi n’a pas abouti."
    } else if report.variant.sent > 0 {
        "La playlist des fragments a été envoyée. Le Mac n’a reçu aucune demande GET pour un fragment."
    } else if report.variant.requested > 0 {
        "La TV a demandé la playlist des fragments. Son envoi n’a pas abouti."
    } else if report.index.sent > 0 {
        "La playlist principale a été envoyée. Le Mac n’a reçu aucune demande GET pour la playlist des fragments."
    } else {
        "La playlist principale n’a pas été envoyée depuis le Mac."
    };
    fn counts(gets: ResourceGets) -> String {
        format!("{}/{}", gets.requested, gets.sent)
    }
    format!(
        "{error} · {detail}\nHTTP GET (demandés/envoyés) : index {}, variante {}, initialisation {}, fragments {}. HEAD {}, OPTIONS {}, ressources indisponibles (404) {}, refus {}, erreurs réseau {}. GET avec Range {}, délais d’écriture dépassés {}, déconnexions {}. Fragments : {} octets écrits, taille maximale demandée {} octets.",
        counts(report.index),
        counts(report.variant),
        counts(report.init),
        counts(report.fragments),
        report.head,
        report.options,
        report.missing,
        report.rejected,
        report.io_errors,
        report.range_requests,
        report.write_timeouts,
        report.disconnects,
        report.fragment_bytes_written,
        report.max_fragment_bytes,
    )
}
fn failure_status(native: &Value, result: Option<&Result<(), String>>) -> Option<String> {
    let cast = result.and_then(|outcome| outcome.as_ref().err());
    let capture = native["error"]
        .as_str()
        .filter(|error| !error.is_empty() && *error != "Partage arrêté.");
    let failure = match (cast, capture) {
        // Keep the exact receiver diagnostic as the prefix so retirement cannot repeat it.
        (Some(cast), Some(capture)) => Some(format!("{cast} · {capture}")),
        (Some(cast), None) => Some(cast.clone()),
        (None, capture) => capture.map(str::to_owned),
    };
    failure.map(|error| {
        let audio = &native["audio"];
        if audio["codec"] == "AAC"
            && let (Some(rate @ (44100 | 48000)), Some(channels @ 1..=2)) =
                (audio["sample_rate"].as_u64(), audio["channels"].as_u64())
        {
            return format!("{error}\nFormat préparé : AAC-LC, {rate} Hz, {channels} canaux.");
        }
        let codec = audio["codec"].as_str().filter(|c| matches!(*c, "FLAC" | "ALAC"));
        match (codec, audio["sample_rate"].as_u64(), audio["bits"].as_u64(), audio["channels"].as_u64()) {
            (Some(codec), Some(rate @ 8000..=384000), Some(bits @ (24 | 32)), Some(channels @ 1..=8)) => format!("{error}\nFormat préparé : {codec}, {rate} Hz, {bits} bits, {channels} canaux. Aucun repli automatique en AAC ou en stéréo."),
            _ => error,
        }
    })
}
#[tauri::command]
pub(crate) fn presentation_status(
    version: u32,
    id: u64,
    state: State<'_, Sharing>,
    window: tauri::Window,
) -> Result<Value, String> {
    admit(version, &window)?;
    let active = state.session.lock().map_err(|_| "Partage indisponible.")?;
    let Some(session) = active.as_ref().filter(|s| s.id == id) else {
        return Ok(json!({"status":"stopped"}));
    };
    if let Ok(mut seen) = session.seen.lock() {
        *seen = Instant::now();
    }
    // SAFETY: status is a malloc-owned NUL-terminated JSON snapshot, copied before releasing it.
    let raw = unsafe { phemios_presentation_state(id) };
    if raw.is_null() {
        return Err("État de partage indisponible.".into());
    }
    let native: Result<Value, _> =
        serde_json::from_slice(unsafe { CStr::from_ptr(raw) }.to_bytes());
    unsafe { phemios_presentation_free(raw.cast()) };
    let native = native.map_err(|e| e.to_string())?;
    let result = session
        .result
        .lock()
        .map_err(|_| "État de partage indisponible.")?;
    if let Some(error) = failure_status(&native, result.as_ref()) {
        return Ok(json!({"status":"error", "error":error}));
    }
    if native["cancelled"] == true {
        return Ok(json!({"status":"stopped"}));
    }
    let stopped = session.cancelled.load(Ordering::Acquire);
    let status = if stopped
        && (session.retiring.load(Ordering::Acquire)
            || session.worker.as_ref().is_some_and(|w| !w.is_finished()))
    {
        "stopping"
    } else if stopped || native["stopped"] == true || result.is_some() {
        "stopped"
    } else if native["external"] == true || session.started.load(Ordering::Acquire) {
        "playing"
    } else {
        "connecting"
    };
    if status == "playing" {
        // SAFETY: this only mutes the exact live capture after owned remote playback.
        unsafe { phemios_presentation_remote_audio(id) };
    }
    Ok(json!({"status":status}))
}
#[tauri::command]
pub(crate) async fn presentation_stop(
    version: u32,
    id: u64,
    state: State<'_, Sharing>,
    window: tauri::Window,
) -> Result<(), String> {
    admit(version, &window)?;
    let retired = {
        let mut active = state.session.lock().map_err(|_| "Partage indisponible.")?;
        let Some(session) = active.as_mut().filter(|s| s.id == id) else {
            return Ok(());
        };
        if session.retiring.swap(true, Ordering::AcqRel) {
            return Err("L’arrêt du partage est déjà en cours.".into());
        }
        session.cancelled.store(true, Ordering::Release);
        (
            session.worker.take(),
            session.server.take(),
            session.result.clone(),
            session.retiring.clone(),
            session.pcm.clone(),
        )
    };
    let (worker, server, result, retiring, pcm) = retired;
    tauri::async_runtime::spawn_blocking(move || {
        let _retirement = Retirement(retiring);
        let outcome = (|| {
            if let Some(worker) = worker {
                worker
                    .join()
                    .map_err(|_| "Arrêt du partage non confirmé.")?;
            }
            if let Some(Err(error)) = result
                .lock()
                .map_err(|_| "État de partage indisponible.")?
                .as_ref()
            {
                return Err(error.clone());
            }
            Ok(())
        })();
        // SAFETY: ID-bound retirement dispatches Cocoa work to its main queue. Keep
        // the PCM destination (and local suppression) until remote retirement finishes.
        unsafe { phemios_presentation_stop(id) };
        if let Some(input) = pcm {
            input.close();
        }
        drop(server);
        outcome
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(())
}

#[cfg(test)]
#[path = "presentation_tests.rs"]
mod tests;

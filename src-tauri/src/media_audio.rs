//! Main-window, exact-session ownership for the app-only native media DSP.
use phemios_core::playback::{MediaCapture, MediaInput, MediaPacket, MediaStatus, Player};
use serde::Deserialize;
use std::sync::Arc;
use tauri::{State, WebviewWindow};
#[cfg(target_os = "macos")]
#[path = "media_audio_native.rs"]
mod native;
#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub(crate) enum Action {
    Prepare {
        device: String,
        policy: String,
        profile: String,
        #[serde(default)]
        capture: Option<MediaCapture>,
    },
    Frames {
        packet: MediaPacket,
    },
    Status {
        revision: u64,
    },
    Profile {
        revision: u64,
        profile: String,
        policy: String,
    },
    Stop {
        revision: u64,
        #[serde(default)]
        capture_token: Option<String>,
    },
    Volume {
        revision: u64,
        value: f64,
    },
}
pub(crate) fn available() -> bool {
    #[cfg(target_os = "macos")]
    {
        native::available()
    }
    #[cfg(not(target_os = "macos"))]
    {
        buffered()
    }
}
pub(crate) fn bootstrap() -> Result<String, String> {
    if !buffered() {
        return Ok(String::new());
    }
    let worklet = serde_json::to_string(include_str!("../../src/library/media-pcm-worklet.js"))
        .map_err(|_| "Initialisation PCM des médias invalide.")?;
    let script = include_str!("media_frame_bootstrap.js").replace(
        "/* PHEMIOS_CAPTURE_CLIENT */",
        include_str!("../../src/library/media-capture-client.js"),
    );
    Ok(format!(
        "(()=>{{const __PHEMIOS_PCM_WORKLET__={worklet};{script} }})();"
    ))
}
pub(crate) fn buffered() -> bool {
    cfg!(any(target_os = "windows", target_os = "linux"))
}
#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn media_audio(
    version: u32,
    source: String,
    session: String,
    action: Action,
    window: WebviewWindow,
    state: State<'_, crate::aede::Aede>,
    player: State<'_, Arc<Player>>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
    input: State<'_, MediaInput>,
) -> Result<MediaStatus, String> {
    crate::aede::bridge(version)?;
    if window.label() != "main" {
        return Err("Le DSP des médias appartient à la fenêtre principale.".into());
    }
    let source = crate::aede::source(Some(&source))?;
    let scope = format!("{}:{session}", source.name());
    let player = player.inner().clone();
    let input = input.inner().clone();
    // Exact retired leases may still clean up after logout; no replacement can match this scope.
    if let Action::Stop {
        revision,
        capture_token,
    } = action
    {
        let routing = hq.routing.clone();
        return crate::aede::blocking(move || {
            let _route = routing.lock().map_err(|_| "État audio indisponible.")?;
            if buffered()
                && !capture_token
                    .as_ref()
                    .is_some_and(|token| input.matches(&scope, token))
            {
                return Ok(MediaStatus::default());
            }
            player.stop_media(revision, &scope)?;
            input.retire(&scope);
            Ok(MediaStatus::default())
        })
        .await;
    }
    if !available() {
        return Err("Le DSP des médias intégrés est indisponible avec cet hôte.".into());
    }
    let client = crate::aede::client(state.owner(source))?;
    if !matches!(
        client.account()["account"]["role"].as_str(),
        Some("user" | "admin")
    ) {
        return Err("Ce compte ne peut pas démarrer de lecture.".into());
    }
    let held = state.owner(source).session.clone();
    let generation = state.owner(source).generation.clone();
    let routing = hq.routing.clone();
    crate::aede::blocking(move || {
        let current =
            move || crate::sessions::with_current(&held, &generation, &session, &client, || Ok(()));
        current()?;
        match action {
            Action::Prepare {
                device,
                policy,
                profile,
                capture,
            } => {
                let _route = routing.lock().map_err(|_| "État audio indisponible.")?;
                // Keep the portable branch type-checked on the host as well as on its target OSes.
                if buffered() {
                    let capture = capture.ok_or("Préparation PCM des médias manquante.")?;
                    let opening = capture.clone();
                    let feed = input.clone();
                    let owner = scope.clone();
                    let preparing = input.clone();
                    let captured_owner = scope.clone();
                    return player.start_media_source(
                        scope,
                        device,
                        policy,
                        profile,
                        move || preparing.activate(&captured_owner, capture),
                        move || feed.arm(&owner, opening.clone()),
                        current,
                    );
                }
                #[cfg(target_os = "macos")]
                {
                    if capture.is_some() {
                        return Err("Entrée PCM incompatible avec la capture native.".into());
                    }
                    player.start_media_source(
                        scope,
                        device,
                        policy,
                        profile,
                        || Ok(()),
                        native::open,
                        current,
                    )
                }
                #[cfg(not(target_os = "macos"))]
                Err("Entrée PCM des médias indisponible.".into())
            }
            Action::Frames { packet } => {
                if !buffered() {
                    return Err("Entrée PCM indisponible sur cette plateforme.".into());
                }
                input.push(&scope, packet)?;
                Ok(MediaStatus::default())
            }
            Action::Profile {
                revision,
                profile,
                policy,
            } => {
                player.media_profile(revision, &scope, &profile, &policy)?;
                player.media_status(revision, &scope)
            }
            Action::Status { revision } => player.media_status(revision, &scope),
            Action::Volume { revision, value } => {
                player.media_volume(revision, &scope, value)?;
                player.media_status(revision, &scope)
            }
            Action::Stop { .. } => Err("Commande de capture invalide.".into()),
        }
    })
    .await
}

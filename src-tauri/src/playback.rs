//! Versioned audio IPC exposes catalog references and public state only.
use crate::aede::{Aede, blocking, bridge, client};
use phemios_core::playback::Player;
use serde_json::Value;
use std::sync::Arc;
use tauri::State;
fn discover_outputs(
    policy: &str,
    connected: impl FnOnce() -> bool,
    devices: impl FnOnce(&str) -> Result<Value, String>,
) -> Result<Value, String> {
    let mut outputs = devices(policy)?;
    #[cfg(target_os = "macos")]
    if matches!(policy, "without-effects" | "dsp") {
        crate::airplay::annotate_outputs(&mut outputs);
    }
    // The virtual entry advertises a change of mode even while listing original-bit DACs.
    if connected() {
        outputs
            .as_array_mut()
            .ok_or("Sorties audio invalides.")?
            .push(serde_json::json!({
                "id": phemios_core::hqplayer::OUTPUT,
                "name": "HQPlayer",
                "default": false,
            }));
    }
    Ok(outputs)
}

#[tauri::command]
pub(crate) async fn playback_devices(
    version: u32,
    player: State<'_, Arc<Player>>,
    policy: Option<String>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
) -> Result<Value, String> {
    bridge(version)?;
    let player = player.inner().clone();
    let controller = hq.controller.clone();
    blocking(move || {
        discover_outputs(
            policy.as_deref().unwrap_or("without-effects"),
            || controller.connected(),
            |policy| player.devices_for(policy),
        )
    })
    .await
}
/// Explicit endpoint gain; keep the output owner stable throughout native admission and readback.
#[tauri::command]
pub(crate) async fn playback_device_volume(
    version: u32,
    device: String,
    expected_device: Option<String>,
    scalar: Option<f32>,
    player: State<'_, Arc<Player>>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
) -> Result<Value, String> {
    bridge(version)?;
    let player = player.inner().clone();
    let routing = hq.routing.clone();
    let controller = hq.controller.clone();
    blocking(move || {
        let _guard = routing.lock().map_err(|_| "État audio indisponible.")?;
        if controller.active() {
            return Err("Cette sortie est contrôlée par HQPlayer.".into());
        }
        player.device_volume(&device, expected_device.as_deref(), scalar)
    })
    .await
}
#[cfg(test)]
#[path = "playback_outputs_tests.rs"]
mod output_tests;

#[tauri::command]
pub(crate) async fn playback_state(
    version: u32,
    state: State<'_, Aede>,
    player: State<'_, Arc<Player>>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
) -> Result<Value, String> {
    bridge(version)?;
    let controller = hq.controller.clone();
    let player = player.inner().clone();
    let routing = hq.routing.clone();
    let source = state.playback_source.clone();
    let (snapshot, origin) = blocking(move || {
        let _guard = routing.lock().map_err(|_| "État audio indisponible.")?;
        let origin = *source.lock().map_err(|_| "État audio indisponible.")?;
        let external = controller.active();
        let mut snapshot = if external {
            controller.snapshot()
        } else {
            player.snapshot()
        }?;
        snapshot["audio_chain"] = if external {
            Value::Null
        } else {
            player.audio_chain()?.unwrap_or(Value::Null)
        };
        Ok((snapshot, origin))
    })
    .await?;
    phemios_core::diagnostics::playback(&snapshot);
    public_snapshot(snapshot, origin)
}
fn validate_hqplayer_start(policy: &str, resumed: bool, fade_in: bool) -> Result<(), String> {
    if !matches!(policy, "dsp" | "without-effects") {
        return Err("Cette sortie ne correspond pas au transport DSD/PCM choisi.".into());
    }
    if fade_in {
        return Err("Le fondu de réveil nécessite une sortie avec volume logiciel.".into());
    }
    if resumed {
        return Err("Reprise enregistrée non disponible avec HQPlayer.".into());
    }
    Ok(())
}
#[tauri::command]
#[expect(
    clippy::too_many_arguments,
    reason = "Versioned flat playback IPC retains its controls and native States while adding exact session admission."
)]
pub(crate) async fn playback_start(
    version: u32,
    tracks: Vec<String>,
    device: String,
    index: usize,
    policy: String,
    expected_session: Option<String>,
    resume: Option<Value>,
    fade_in: Option<bool>,
    player: State<'_, Arc<Player>>,
    state: State<'_, Aede>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
) -> Result<Value, String> {
    bridge(version)?;
    let resume = resume
        .map(|value| phemios_core::playback::ResumeStart::parse(value, tracks.len(), index))
        .transpose()?;
    let fade_in = fade_in.unwrap_or(false);
    if device == phemios_core::hqplayer::OUTPUT {
        validate_hqplayer_start(&policy, resume.is_some(), fade_in)?;
    }
    let (origin, _) = phemios_core::federation::resolve(tracks.first().ok_or("Sélection vide.")?)?;
    let tracks = tracks
        .iter()
        .map(|reference| {
            let (source, raw) = phemios_core::federation::resolve(reference)?;
            if source != origin {
                return Err(
                    "Lecture de plusieurs origines non prise en charge dans une seule file.".into(),
                );
            }
            Ok(raw)
        })
        .collect::<Result<Vec<_>, String>>()?;
    let ticket = expected_session.ok_or("Session invalide.")?;
    let client = client(state.owner(origin))?;
    let owner = state.owner(origin).session.clone();
    let owner_generation = state.owner(origin).generation.clone();
    crate::sessions::with_current(&owner, &owner_generation, &ticket, &client, || Ok(()))?;
    let source = state.playback_source.clone();
    let player = player.inner().clone();
    let controller = hq.controller.clone();
    let routing = hq.routing.clone();
    let published = hq.published_epoch.clone();
    let endpoint = (device == phemios_core::hqplayer::OUTPUT).then(|| hq.capture_profile());
    let generation = hq.reserve_transport();
    let output = hq.inner().clone();
    blocking(move || {
        crate::sessions::with_current(&owner, &owner_generation, &ticket, &client, || Ok(()))?;
        let configured = endpoint
            .map(|ticket| output.profile_at(ticket))
            .transpose()?;
        let current = || {
            output.transport_current(generation)
                && owner_generation
                    .load(std::sync::atomic::Ordering::SeqCst)
                    .to_string()
                    == ticket
                && configured
                    .as_ref()
                    .is_none_or(|(profile, _)| output.profile_current(*profile))
        };
        let prepared = if let Some((_, mappings)) = configured.as_ref() {
            client.require_unrestricted_output_admitted(|| {
                crate::sessions::with_current(&owner, &owner_generation, &ticket, &client, || {
                    Ok(())
                })?;
                if current() {
                    Ok(())
                } else {
                    Err("Lecture annulée ou session remplacée.".into())
                }
            })?;
            Some(phemios_core::hqplayer::Controller::prepare(
                &client,
                tracks.clone(),
                index,
                mappings,
                current,
            )?)
        } else {
            None
        };
        let _guard = routing.lock().map_err(|_| "État audio indisponible.")?;
        crate::playback_routing::replace(
            &published,
            generation,
            || {
                crate::sessions::with_current(&owner, &owner_generation, &ticket, &client, || {
                    if current() {
                        Ok(())
                    } else {
                        Err("Lecture annulée ou session remplacée.".into())
                    }
                })
            },
            || {
                crate::playback_routing::stop_for_start(
                    configured.is_some(),
                    || player.halt(),
                    || player.clear(),
                    || controller.halt(),
                )
            },
            || {
                crate::playback_routing::with_source(&source, origin, || {
                    if let Some(selection) = prepared {
                        controller.start(selection, current)
                    } else {
                        player.start_with_fade(
                            client.clone(),
                            tracks,
                            device,
                            index,
                            &policy,
                            resume,
                            fade_in,
                        )
                    }
                })
            },
        )?;
        // Native admission already owns routing. The first poll must not be required
        // to identify the newly accepted visit. HQPlayer polls its external clock separately.
        Ok(if configured.is_some() {
            Value::Null
        } else {
            acknowledged_snapshot(&player, origin)
        })
    })
    .await
}
#[tauri::command]
pub(crate) async fn playback_control(
    version: u32,
    action: String,
    value: Value,
    player: State<'_, Arc<Player>>,
    state: State<'_, Aede>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
) -> Result<Value, String> {
    bridge(version)?;
    let player = player.inner().clone();
    let controller = hq.controller.clone();
    let routing = hq.routing.clone();
    let source = state.playback_source.clone();
    let published = hq.published_epoch.clone();
    let generation = if matches!(action.as_str(), "stop" | "clear") {
        Some(hq.reserve_transport())
    } else if crate::playback_routing::targets_output(&action) {
        Some(published.load(std::sync::atomic::Ordering::SeqCst))
    } else {
        None
    };
    blocking(move || {
        crate::playback_routing::control(&routing, &published, generation, &action, || {
            if action == "clear" {
                controller.clear()?;
                player.clear()?;
                return player.snapshot();
            }
            if action == "remove" {
                if controller.active() {
                    return Err("Le retrait de piste HQPlayer n’est pas pris en charge.".into());
                }
                let id = value["queue_id"]
                    .as_u64()
                    .ok_or("File de lecture invalide.")?;
                let occurrence = value["index"]
                    .as_u64()
                    .filter(|index| *index < 4096)
                    .ok_or("File de lecture invalide.")? as usize;
                player.remove(id, occurrence)?;
                let origin = *source.lock().map_err(|_| "État audio indisponible.")?;
                return public_snapshot(player.snapshot()?, origin);
            }
            if controller.active() {
                if action == "stop" {
                    controller.halt()?;
                    return Ok(Value::Null);
                }
                return controller.control(&action, value);
            }
            if action == "seek" {
                return player
                    .seek(value.as_u64().ok_or("Position invalide.")?)
                    .map(|ticket| serde_json::json!({"seek_id": ticket}));
            }
            if action == "stop" {
                let origin = *source.lock().map_err(|_| "État audio indisponible.")?;
                player.halt()?;
                return Ok(acknowledged_snapshot(&player, origin));
            }
            player.control(&action, value)?;
            Ok(Value::Null)
        })
    })
    .await
}

/// Append only to the captured queue and authenticated source, without rerouting output.
#[tauri::command]
pub(crate) async fn playback_append(
    version: u32,
    tracks: Vec<String>,
    queue_id: u64,
    expected_total: usize,
    expected_session: Option<String>,
    player: State<'_, Arc<Player>>,
    state: State<'_, Aede>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
) -> Result<(), String> {
    bridge(version)?;
    let (origin, _) = phemios_core::federation::resolve(tracks.first().ok_or("Sélection vide.")?)?;
    let tracks = tracks
        .iter()
        .map(|r| {
            let (source, raw) = phemios_core::federation::resolve(r)?;
            if source != origin {
                return Err(
                    "Lecture de plusieurs origines non prise en charge dans une seule file.".into(),
                );
            }
            Ok(raw)
        })
        .collect::<Result<Vec<_>, String>>()?;
    let ticket = expected_session.ok_or("Session invalide.")?;
    let client = client(state.owner(origin))?;
    let owner = state.owner(origin).session.clone();
    let owner_generation = state.owner(origin).generation.clone();
    let source = state.playback_source.clone();
    let player = player.inner().clone();
    let routing = hq.routing.clone();
    let controller = hq.controller.clone();
    blocking(move || {
        let _guard = routing.lock().map_err(|_| "État audio indisponible.")?;
        if controller.active() {
            return Err("L’ajout à la file HQPlayer n’est pas pris en charge.".into());
        }
        if *source.lock().map_err(|_| "État audio indisponible.")? != origin {
            return Err(
                "Lecture de plusieurs origines non prise en charge dans une seule file.".into(),
            );
        }
        crate::sessions::with_current(&owner, &owner_generation, &ticket, &client, || {
            player.append(queue_id, expected_total, tracks)
        })
    })
    .await
}

// A missing snapshot must not turn an accepted transport command into a refusal.
fn acknowledged_snapshot(player: &Player, origin: phemios_core::federation::Source) -> Value {
    player
        .snapshot()
        .and_then(|value| public_snapshot(value, origin))
        .unwrap_or(Value::Null)
}

// CD references belong to an anonymous local source, never the selected Aède authority.
fn public_snapshot(
    value: Value,
    origin: phemios_core::federation::Source,
) -> Result<Value, String> {
    if value["source"] == "cd" {
        Ok(value)
    } else {
        crate::aede::public(value, origin)
    }
}

#[cfg(test)]
#[path = "playback_cd_tests.rs"]
mod cd_tests;

/// Only an explicit native dialog can supply a local impulse path.
#[tauri::command]
pub(crate) async fn playback_impulse(
    version: u32,
    app: tauri::AppHandle,
    player: State<'_, Arc<Player>>,
) -> Result<bool, String> {
    use tauri_plugin_dialog::DialogExt;
    bridge(version)?;
    let player = player.inner().clone();
    blocking(move || {
        let ticket = player.begin_impulse()?;
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Convolution filter WAV / FLAC", &["wav", "flac"])
            .blocking_pick_file()
        else {
            return Ok(false);
        };
        let path = file
            .into_path()
            .map_err(|_| "Réponse impulsionnelle illisible.")?;
        player.import_impulse_at(&path, ticket).map(|_| true)
    })
    .await
}

/// Portable profile interoperability is delegated to the common Aède codec.
#[tauri::command]
pub(crate) async fn playback_profile(
    version: u32,
    player: State<'_, Arc<Player>>,
    profile: Option<String>,
    base: Option<String>,
    response_rate: Option<u32>,
    operation: Option<String>,
) -> Result<String, String> {
    bridge(version)?;
    let player = player.inner().clone();
    blocking(move || {
        let document = match base {
            Some(base) => player.merged_profile_document(
                &base,
                profile.as_deref().ok_or("Missing profile patch.")?,
            ),
            None => player.profile_document(profile.as_deref()),
        }?;
        phemios_core::playback::profile_reply_with_quiet(
            &document,
            response_rate,
            operation.as_deref(),
            || player.halt(),
        )
    })
    .await
}

/// Shared local renderer library; no account, source path or audio command enters this operation.
#[tauri::command]
pub(crate) async fn playback_presets(version: u32, request: String) -> Result<String, String> {
    bridge(version)?;
    blocking(move || phemios_core::playback::PresetStore::shared()?.execute(&request)).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub(crate) async fn audio_chain_benchmark(
    version: u32,
    source: String,
    session: String,
    id: String,
    request: String,
    cancel: bool,
    window: tauri::WebviewWindow,
    state: State<'_, Aede>,
    player: State<'_, Arc<Player>>,
) -> Result<Value, String> {
    bridge(version)?;
    if window.label() != "main" {
        return Err("La mesure DSP appartient à la fenêtre principale.".into());
    }
    if id.len() > 160 || request.len() != 32 || !request.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err("Identifiant de mesure invalide.".into());
    }
    let player = player.inner().clone();
    if cancel {
        player.cancel_chain_benchmark(&request)?;
        return Ok(Value::Null);
    }
    let source = crate::aede::source(Some(&source))?;
    let client = client(state.owner(source))?;
    let held = state.owner(source).session.clone();
    let generation = state.owner(source).generation.clone();
    blocking(move || {
        player.benchmark_chain(&id, &request, || {
            crate::sessions::with_current(&held, &generation, &session, &client, || Ok(()))
        })
    })
    .await
}

//! Native-only folder picker and application-owned Aède lifecycle.
use crate::aede::{Aede, blocking, bridge, client};
use serde_json::{Value, json};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
#[tauri::command]
pub(crate) async fn local_status(version: u32, state: State<'_, Aede>) -> Result<Value, String> {
    bridge(version)?;
    let engine = state.engine.clone();
    blocking(move || engine.lock().map_err(|_| "Moteur local occupé.")?.status()).await
}
#[tauri::command]
pub(crate) async fn local_start(version: u32, state: State<'_, Aede>) -> Result<Value, String> {
    bridge(version)?;
    let lifecycle = state.local_lifecycle.clone();
    let (ticket, generation) = lifecycle.begin(|| {
        Ok(state
            .local
            .generation
            .load(std::sync::atomic::Ordering::SeqCst))
    })?;
    let engine = state.engine.clone();
    let session = state.local.session.clone();
    let owner_generation = state.local.generation.clone();
    blocking(move || {
        lifecycle
            .with_resource(&engine, ticket, |engine| {
                let client = engine.start_managed()?;
                lifecycle.publish(ticket, || {
                    crate::sessions::publish_login(
                        &session,
                        &owner_generation,
                        generation,
                        client,
                        true,
                    )
                })
            })?
            .ok_or_else(|| "Démarrage local annulé.".into())
    })
    .await
}
#[tauri::command]
pub(crate) async fn local_login(
    version: u32,
    username: String,
    password: String,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    let lifecycle = state.local_lifecycle.clone();
    let (ticket, generation) = lifecycle.begin(|| {
        Ok(state
            .local
            .generation
            .load(std::sync::atomic::Ordering::SeqCst))
    })?;
    let engine = state.engine.clone();
    let session = state.local.session.clone();
    let epoch = state.local.generation.clone();
    let snapshot = state.local.snapshot.clone();
    blocking(move || {
        lifecycle
            .with_resource(&engine, ticket, |engine| {
                let client = engine.login_account(&username, &password)?;
                let account = crate::sessions::publish_checked_login(
                    client.clone(),
                    |client| {
                        lifecycle.publish(ticket, || {
                            crate::sessions::publish_login(
                                &session, &epoch, generation, client, false,
                            )
                        })
                    },
                    |client| {
                        client
                            .request("DELETE", "/api/auth/v1/session", &[], None)
                            .map(|_| ())
                    },
                )?;
                crate::sessions::with_current(
                    &session,
                    &epoch,
                    account["nativeSession"]
                        .as_str()
                        .ok_or("Session native indisponible.")?,
                    &client,
                    || {
                        *snapshot.lock().map_err(|_| "Cache natif indisponible.")? = None;
                        Ok(())
                    },
                )?;
                Ok(account)
            })?
            .ok_or_else(|| "Connexion locale annulée.".into())
    })
    .await
}

/// Replace the bootstrap credentials without changing the account's personal-data owner.
#[tauri::command]
pub(crate) async fn local_initialize_account(
    version: u32,
    username: String,
    password: String,
    expected_session: String,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    let current = client(&state.local)?;
    let lifecycle = state.local_lifecycle.clone();
    let session = state.local.session.clone();
    let generation = state.local.generation.clone();
    let (ticket, epoch) = lifecycle.begin(|| {
        crate::sessions::with_current(&session, &generation, &expected_session, &current, || {
            Ok(generation.load(std::sync::atomic::Ordering::SeqCst))
        })
    })?;
    let engine = state.engine.clone();
    blocking(move || {
        lifecycle
            .with_resource(&engine, ticket, |engine| {
                crate::sessions::with_current(
                    &session,
                    &generation,
                    &expected_session,
                    &current,
                    || Ok(()),
                )?;
                let client = engine.initialize_account(&current, &username, &password)?;
                crate::sessions::publish_checked_login(
                    client,
                    |client| {
                        lifecycle.publish(ticket, || {
                            crate::sessions::publish_login(
                                &session,
                                &generation,
                                epoch,
                                client,
                                true,
                            )
                        })
                    },
                    |client| {
                        client
                            .request("DELETE", "/api/auth/v1/session", &[], None)
                            .map(|_| ())
                    },
                )
            })?
            .ok_or_else(|| "Initialisation locale annulée.".into())
    })
    .await
}

#[tauri::command]
pub(crate) async fn local_stop(
    version: u32,
    state: State<'_, Aede>,
    player: State<'_, std::sync::Arc<phemios_core::playback::Player>>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
) -> Result<(), String> {
    bridge(version)?;
    let lifecycle = state.local_lifecycle.clone();
    let (ticket, audio_stop) = lifecycle.begin(|| {
        let generation = hq.reserve_cleanup();
        crate::sessions::invalidate(&state.local.session, &state.local.generation)?;
        Ok(generation)
    })?;
    let published = hq.published_epoch.clone();
    let player = player.inner().clone();
    let controller = hq.controller.clone();
    let routing = hq.routing.clone();
    let source = state.playback_source.clone();
    let engine = state.engine.clone();
    blocking(move || {
        phemios_core::session_cleanup::complete(
            || {
                crate::playback_routing::retire(&routing, &published, audio_stop, || {
                    if *source.lock().map_err(|_| "État audio indisponible.")?
                        == phemios_core::federation::Source::Local
                    {
                        return phemios_core::session_cleanup::complete(
                            || player.halt(),
                            || controller.halt(),
                        );
                    }
                    Ok(())
                })
            },
            || {
                lifecycle
                    .with_resource(&engine, ticket, |engine| engine.stop())
                    .map(|_| ())
            },
        )
    })
    .await
}

#[tauri::command]
pub(crate) async fn local_pick_roots(
    version: u32,
    app: AppHandle,
    expected_session: Option<String>,
    state: State<'_, Aede>,
) -> Result<bool, String> {
    bridge(version)?;
    let engine = state.engine.clone();
    let session = state.local.session.clone();
    let generation = state.local.generation.clone();
    let client = client(&state.local)?;
    let ticket = expected_session.unwrap_or_else(|| {
        generation
            .load(std::sync::atomic::Ordering::SeqCst)
            .to_string()
    });
    crate::sessions::with_current(&session, &generation, &ticket, &client, || Ok(()))?;
    blocking(move || {
        let Some(files) = app.dialog().file().blocking_pick_folders() else {
            return Ok(false);
        };
        let paths = files
            .into_iter()
            .map(|file| {
                file.into_path()
                    .map_err(|_| "Dossier natif invalide.".to_owned())
            })
            .collect::<Result<Vec<_>, _>>()?;
        // Match local_start's engine → account lock order and recheck after the OS picker.
        let engine = engine.lock().map_err(|_| "Moteur local occupé.")?;
        crate::sessions::with_current(&session, &generation, &ticket, &client, || {
            engine.add_roots(&paths)
        })
    })
    .await
}
/// Select exclusion candidates without adding roots or mutating the catalogue.
#[tauri::command]
pub(crate) async fn local_pick_exclusions(
    version: u32,
    app: AppHandle,
) -> Result<Vec<String>, String> {
    bridge(version)?;
    blocking(move || {
        let Some(files) = app.dialog().file().blocking_pick_folders() else {
            return Ok(Vec::new());
        };
        if files.len() > 64 {
            return Err("Trop de dossiers sélectionnés.".into());
        }
        files
            .into_iter()
            .map(|file| {
                let path = file
                    .into_path()
                    .map_err(|_| "Dossier natif invalide.".to_owned())?;
                let value = path
                    .to_str()
                    .ok_or("Le chemin du dossier doit être UTF-8.")?;
                if !path.is_absolute() || value.len() > 4096 || value.contains('\0') {
                    return Err("Dossier invalide.".into());
                }
                Ok(value.to_owned())
            })
            .collect()
    })
    .await
}
#[tauri::command]
pub(crate) async fn local_scan(
    version: u32,
    full: bool,
    threads: u64,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    let client = client(&state.local)?;
    let engine = state.engine.clone();
    let session = state.local.session.clone();
    let generation = state.local.generation.clone();
    let ticket = generation
        .load(std::sync::atomic::Ordering::SeqCst)
        .to_string();
    blocking(move || {
        let current =
            || crate::sessions::with_current(&session, &generation, &ticket, &client, || Ok(()));
        let body = engine
            .lock()
            .map_err(|_| "Moteur local occupé.")?
            .scan_request(full, threads)?;
        let result =
            client.request_admitted("POST", "/api/admin/v1/scan", &[], Some(&body), current)?;
        let engine = engine.lock().map_err(|_| "Moteur local occupé.")?;
        crate::sessions::with_current(&session, &generation, &ticket, &client, || {
            engine.accepted_scan()
        })?;
        Ok(result)
    })
    .await
}
#[tauri::command]
pub(crate) async fn local_root_action(
    version: u32,
    path: String,
    action: String,
    state: State<'_, Aede>,
) -> Result<(), String> {
    bridge(version)?;
    let engine = state.engine.clone();
    blocking(move || {
        engine
            .lock()
            .map_err(|_| "Moteur local occupé.")?
            .root_action(&path, &action)
    })
    .await
}
#[tauri::command]
pub(crate) async fn local_keys(
    version: u32,
    fanart: String,
    acoustid: String,
    remove_fanart: bool,
    remove_acoustid: bool,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    let engine = state.engine.clone();
    blocking(move || {
        let mut engine = engine.lock().map_err(|_| "Moteur local occupé.")?;
        engine.keys(&fanart, &acoustid, remove_fanart, remove_acoustid)?;
        Ok(json!({"restartRequired":true}))
    })
    .await
}

#[tauri::command]
pub(crate) async fn local_discogs(
    version: u32,
    token: String,
    remove: bool,
    state: State<'_, Aede>,
) -> Result<(), String> {
    bridge(version)?;
    let engine = state.engine.clone();
    blocking(move || {
        engine
            .lock()
            .map_err(|_| "Moteur local occupé.")?
            .set_discogs_token(&token, remove)
    })
    .await
}

#[cfg(test)]
#[path = "local_tests.rs"]
mod tests;

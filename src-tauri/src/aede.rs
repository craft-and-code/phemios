//! Narrow native API bridge, with process-only sessions and application-owned cache.
use phemios_core::{cache::Cache, network::Client};
use serde_json::Value;
use std::collections::BTreeMap;
use std::sync::{Arc, Mutex};
use tauri::State;

pub(crate) struct SourceState {
    pub(crate) session: Arc<Mutex<Option<Client>>>,
    pub(crate) generation: Arc<std::sync::atomic::AtomicU64>,
    pub(crate) cache: Cache,
    pub(crate) snapshot: crate::snapshots::Snapshot,
}
pub(crate) struct Aede {
    pub(crate) server: SourceState,
    pub(crate) local: SourceState,
    pub(crate) engine: Arc<Mutex<phemios_core::local::Engine>>,
    pub(crate) local_lifecycle: Arc<crate::local_lifecycle::Lifecycle>,
    pub(crate) playback_source: Arc<Mutex<phemios_core::federation::Source>>,
    pub(crate) articles: Arc<Mutex<phemios_core::article_store::Store>>,
    pub(crate) podcasts: Arc<Mutex<phemios_core::podcast_store::Store>>,
    // Exact OS Downloads directory, shared by direct exports; never ascend or append a category.
    pub(crate) downloads: std::path::PathBuf,
}
impl Aede {
    pub(crate) fn owner(&self, source: phemios_core::federation::Source) -> &SourceState {
        match source {
            phemios_core::federation::Source::Local => &self.local,
            phemios_core::federation::Source::Server => &self.server,
        }
    }
}
pub(crate) fn source(value: Option<&str>) -> Result<phemios_core::federation::Source, String> {
    phemios_core::federation::Source::parse(value.unwrap_or("server"))
}
pub(crate) fn public(
    mut value: Value,
    owner: phemios_core::federation::Source,
) -> Result<Value, String> {
    phemios_core::federation::map(&mut value, owner, true)?;
    Ok(value)
}

pub(crate) fn bridge(version: u32) -> Result<(), String> {
    phemios_core::validate_bridge(version).map_err(str::to_owned)
}
pub(crate) fn client(state: &SourceState) -> Result<Client, String> {
    state
        .session
        .lock()
        .map_err(|_| "Session native indisponible.".to_string())?
        .clone()
        .ok_or_else(|| "Connectez-vous à Aède.".into())
}
pub(crate) async fn blocking<T: Send + 'static>(
    work: impl FnOnce() -> Result<T, String> + Send + 'static,
) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(work)
        .await
        .map_err(|_| "Opération native interrompue.".to_string())?
}

/// Read only the existing process session; this neither logs in nor probes the remote server.
#[tauri::command]
pub(crate) fn aede_session(
    version: u32,
    source: Option<String>,
    state: State<'_, Aede>,
) -> Result<Option<Value>, String> {
    bridge(version)?;
    let state = state.owner(self::source(source.as_deref())?);
    crate::sessions::current(&state.session, &state.generation)
}

#[tauri::command]
pub(crate) async fn aede_login(
    version: u32,
    server: String,
    username: String,
    password: String,
    certificate: Option<Vec<u8>>,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    let generation = state
        .server
        .generation
        .load(std::sync::atomic::Ordering::SeqCst);
    let session = state.server.session.clone();
    let current_generation = state.server.generation.clone();
    let (client, account) = blocking(move || {
        let client = match certificate {
            Some(certificate) => Client::login_pinned(&server, &username, &password, &certificate),
            None => Client::login(&server, &username, &password),
        }?;
        let account = crate::sessions::publish_remote_login(
            &session,
            &current_generation,
            generation,
            client.clone(),
            |rejected| {
                rejected
                    .request("DELETE", "/api/auth/v1/session", &[], None)
                    .map(|_| ())
            },
        )?;
        Ok((client, account))
    })
    .await?;
    if account["account"]["parental_enabled"] == true {
        crate::sessions::with_current(
            &state.server.session,
            &state.server.generation,
            account["nativeSession"]
                .as_str()
                .ok_or("Session native indisponible.")?,
            &client,
            || {
                *state
                    .server
                    .snapshot
                    .lock()
                    .map_err(|_| "Cache natif indisponible.")? = None;
                Ok(())
            },
        )?;
    }
    Ok(account)
}
#[tauri::command]
pub(crate) async fn aede_logout(
    version: u32,
    source: Option<String>,
    state: State<'_, Aede>,
    player: State<'_, std::sync::Arc<phemios_core::playback::Player>>,
    hq: State<'_, crate::hqplayer::HqPlayer>,
) -> Result<(), String> {
    bridge(version)?;
    let retiring_source = self::source(source.as_deref())?;
    let owner = state.owner(retiring_source);
    let generation = hq.reserve_cleanup();
    let published = hq.published_epoch.clone();
    let session = crate::sessions::invalidate(&owner.session, &owner.generation)?;
    let player = player.inner().clone();
    let controller = hq.controller.clone();
    let routing = hq.routing.clone();
    let source = state.playback_source.clone();
    blocking(move || {
        phemios_core::session_cleanup::complete(
            || {
                crate::playback_routing::retire(&routing, &published, generation, || {
                    if *source.lock().map_err(|_| "État audio indisponible.")? == retiring_source {
                        return phemios_core::session_cleanup::complete(
                            || player.halt(),
                            || controller.halt(),
                        );
                    }
                    Ok(())
                })
            },
            || match session {
                Some(client) => client
                    .request("DELETE", "/api/auth/v1/session", &[], None)
                    .map(|_| ()),
                None => Ok(()),
            },
        )
    })
    .await
}

#[tauri::command]
pub(crate) async fn aede_sync(
    version: u32,
    source: Option<String>,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    let origin = self::source(source.as_deref())?;
    let state = state.owner(origin);
    let client = client(state)?;
    let cache = state.cache.clone();
    let session = state.session.clone();
    let retained = state.snapshot.clone();
    let snapshot =
        blocking(move || crate::snapshots::synchronize(session, retained, cache, client)).await?;
    public(snapshot, origin)
}
/// The webview chooses no path or source: this action only removes the disconnected remote cache.
#[tauri::command]
pub(crate) async fn aede_clear_server_cache(
    version: u32,
    state: State<'_, Aede>,
) -> Result<(), String> {
    bridge(version)?;
    let session = state.server.session.clone();
    let retained = state.server.snapshot.clone();
    let cache = state.server.cache.clone();
    let generation = state.server.generation.clone();
    let captured = generation.load(std::sync::atomic::Ordering::SeqCst);
    blocking(move || {
        crate::snapshots::clear(&session, &retained, &cache, || {
            generation.load(std::sync::atomic::Ordering::SeqCst) == captured
        })
    })
    .await
}
#[derive(serde::Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub(crate) enum ImageCacheAction {
    Status,
    Limit { mib: u32 },
    Clear,
    RefreshArtist { reference: String },
}

/// Device-wide controls are confined to the application-owned image cache.
#[tauri::command]
pub(crate) async fn aede_image_cache(
    version: u32,
    action: ImageCacheAction,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    let (cache, target) = match &action {
        ImageCacheAction::RefreshArtist { reference } => {
            let (origin, reference) = phemios_core::federation::resolve(reference)?;
            let source = state.owner(origin);
            let snapshot = source
                .snapshot
                .lock()
                .map_err(|_| "Cache natif indisponible.")?
                .clone()
                .ok_or("Synchronisez le catalogue avant les images.")?;
            (source.cache.clone(), Some((snapshot, reference)))
        }
        _ => (state.server.cache.clone(), None),
    };
    let usage = blocking(move || match (action, target) {
        (ImageCacheAction::Status, _) => cache.image_usage(),
        (ImageCacheAction::Limit { mib }, _) => cache.set_image_limit(mib),
        (ImageCacheAction::Clear, _) => cache.clear_images(),
        (ImageCacheAction::RefreshArtist { .. }, Some((snapshot, reference))) => {
            cache.clear_artist_images(&snapshot, &reference)
        }
        _ => Err("Référence d’artiste invalide.".into()),
    })
    .await?;
    Ok(serde_json::json!({
        "usedBytes": usage.used_bytes,
        "limitMib": usage.limit_mib,
        "maxMib": usage.max_mib,
    }))
}

#[tauri::command]
pub(crate) async fn aede_cache(
    version: u32,
    source: Option<String>,
    state: State<'_, Aede>,
) -> Result<Option<Value>, String> {
    bridge(version)?;
    let origin = self::source(source.as_deref())?;
    let state = state.owner(origin);
    let cache = state.cache.clone();
    let retained = state.snapshot.clone();
    let session = state.session.clone();
    let snapshot = blocking(move || {
        let client = session
            .lock()
            .map_err(|_| "Session native indisponible.")?
            .clone();
        if let Some(client) = client
            && client
                .parental_status_admitted(|| {
                    crate::sessions::dispatch(&session, &client, || Ok(()))
                })?
                .is_some_and(|value| value["policy"]["enabled"] == true)
        {
            let snapshot = retained
                .lock()
                .map_err(|_| "Cache natif indisponible.")?
                .clone();
            return snapshot
                .map(|value| {
                    client.admit_snapshot_admitted(&value, || {
                        crate::sessions::dispatch(&session, &client, || Ok(()))
                    })?;
                    Ok(value.as_ref().clone())
                })
                .transpose();
        }
        crate::snapshots::load(cache, retained)
    })
    .await?;
    snapshot.map(|value| public(value, origin)).transpose()
}
#[tauri::command]
pub(crate) async fn aede_request(
    version: u32,
    method: String,
    path: String,
    query: BTreeMap<String, String>,
    body: Option<Value>,
    source: Option<String>,
    expected_session: Option<String>,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    let method_label = method.clone();
    let path_label = path.clone();
    let result = aede_request_inner(
        version,
        method,
        path,
        query,
        body,
        source,
        expected_session,
        state,
    )
    .await;
    if let Err(error) = &result {
        phemios_core::diagnostics::request_failure(&method_label, &path_label, error);
    }
    result
}
async fn aede_request_inner(
    version: u32,
    method: String,
    path: String,
    mut query: BTreeMap<String, String>,
    mut body: Option<Value>,
    source: Option<String>,
    expected_session: Option<String>,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    if matches!(
        path.as_str(),
        "/api/admin/v1/library-tools/documents" | "/api/me/v1/backup"
    ) {
        return Err("Utilisez le transfert natif de documents Aède.".into());
    }
    let fallback = self::source(source.as_deref())?;
    if path == "/api/me/v1/reattachments" {
        phemios_core::federation::recovery_query(&mut query, fallback)?;
        if let Some(value) = &mut body {
            phemios_core::federation::recovery_map(value, fallback, false)?;
        }
    }
    let file_tags = matches!(
        path.as_str(),
        "/api/admin/v1/file-tags/read"
            | "/api/admin/v1/file-tags/write"
            | "/api/admin/v1/file-tags/musicbrainz"
            | "/api/admin/v1/file-tags/identify"
            | "/api/admin/v1/file-tags/pictures"
    );
    let origin = if file_tags {
        let origin = phemios_core::federation::request_origin(&mut query, &mut None, fallback)?;
        if let Some(value) = &mut body {
            phemios_core::federation::file_tags_map(value, origin, false)?;
        }
        origin
    } else {
        phemios_core::federation::request_origin(&mut query, &mut body, fallback)?
    };
    // Owner-bearing reads and all mutations must retain the frontend's original
    // process ticket; choosing whichever client is current after IPC queuing is unsafe.
    if expected_session.is_none()
        && (method != "GET"
            || path.starts_with("/api/me/")
            || path.starts_with("/api/auth/")
            || path.starts_with("/api/admin/"))
    {
        return Err("Session remplacée ou déconnectée. Reconnectez-vous.".into());
    }
    let client = client(state.owner(origin))?;
    if origin == phemios_core::federation::Source::Local {
        if matches!(method.as_str(), "POST" | "PATCH")
            && path.starts_with("/api/admin/v1/accounts")
            && let Some(username) = body.as_ref().and_then(|body| body["username"].as_str())
        {
            phemios_core::network::personal_account_name(username)?;
        }
        let identity = client.account();
        phemios_core::network::managed_account_request(
            &method,
            &path,
            identity["account"]["username"]
                .as_str()
                .ok_or("Compte local invalide.")?,
        )?;
    }
    let session = state.owner(origin).session.clone();
    let generation = state.owner(origin).generation.clone();
    let engine = state.engine.clone();
    blocking(move || {
        crate::sessions::scoped_dispatch(
            &session,
            &generation,
            expected_session.as_deref(),
            &client,
            || {
                let current = || {
                    crate::sessions::scoped_dispatch(
                        &session,
                        &generation,
                        expected_session.as_deref(),
                        &client,
                        || Ok(()),
                    )
                };
                let logo_update = path == "/api/admin/v1/label-logo";
                let logo_search = logo_update
                    && body
                        .as_ref()
                        .is_some_and(|body| body["bytes"].is_null() && body["candidate"].is_null());
                // The user-authorized AcoustID key reaches only the local embedded engine.
                let contribution = path == "/api/admin/v1/library-tools/acoustid";
                if (contribution || path == "/api/admin/v1/file-tags/identify")
                    && body
                        .as_ref()
                        .is_some_and(|b| b.get("service_keys").is_some())
                {
                    return Err(
                        "Les clés des sources externes restent dans la configuration native."
                            .into(),
                    );
                }
                let acoustic = origin == phemios_core::federation::Source::Local
                    && (contribution && method == "POST"
                        || path == "/api/admin/v1/file-tags/identify"
                            && body.as_ref().is_some_and(|b| b["operation"] == "analyze"));
                if method == "POST" && (path == "/api/admin/v1/fetch" || logo_update || acoustic) {
                    if client.account()["account"]["role"] != "admin" {
                        return Err("Un administrateur Aède est nécessaire.".into());
                    }
                    let mut keys = if logo_update
                        && (!logo_search
                            || (origin != phemios_core::federation::Source::Local
                                && !body.as_ref().is_some_and(|body| body["preview"] == true)))
                    {
                        serde_json::json!({})
                    } else {
                        engine
                            .lock()
                            .map_err(|_| "Moteur local occupé.")?
                            .fetch_keys()?
                    };
                    if let Some(keys) = keys.as_object_mut() {
                        if logo_search || origin != phemios_core::federation::Source::Local {
                            keys.remove("acoustid_user");
                        }
                        if acoustic {
                            keys.remove("fanart");
                        }
                    }
                    let discogs_search = logo_search
                        && body.as_ref().is_some_and(|body| {
                            body["discogs_fallback"] == true
                                && body["discogs_image"] == true
                                && body["reference"]
                                    .as_str()
                                    .is_some_and(|value| value.starts_with("label:"))
                        });
                    let discogs_token = if discogs_search {
                        engine
                            .lock()
                            .map_err(|_| "Moteur local occupé.")?
                            .discogs_token()?
                    } else {
                        None
                    };
                    let status = if discogs_token.is_some()
                        || keys.as_object().is_some_and(|rows| !rows.is_empty())
                    {
                        client.request_admitted("GET", "/api/v1/status", &[], None, current)?
                    } else {
                        serde_json::json!({})
                    };
                    phemios_core::enrichment::attach_service_keys(
                        body.as_mut().ok_or("Demande d’enrichissement invalide.")?,
                        &keys,
                        &status,
                    )?;
                    if logo_update {
                        phemios_core::enrichment::attach_discogs_token(
                            body.as_mut().ok_or("Demande de logo invalide.")?,
                            discogs_token.as_deref(),
                            &status,
                        )?;
                    }
                }
                let query: Vec<_> = query
                    .iter()
                    .map(|(key, value)| (key.as_str(), value.as_str()))
                    .collect();
                crate::sessions::scoped_dispatch(
                    &session,
                    &generation,
                    expected_session.as_deref(),
                    &client,
                    || {
                        let mut reply = client.request_admitted(
                            &method,
                            &path,
                            &query,
                            body.as_ref(),
                            current,
                        )?;
                        if path == "/api/me/v1/reattachments" {
                            phemios_core::federation::recovery_map(&mut reply, origin, true)?;
                        }
                        if file_tags {
                            phemios_core::federation::file_tags_map(&mut reply, origin, true)?;
                            Ok(reply)
                        } else {
                            public(reply, origin)
                        }
                    },
                )
            },
        )
    })
    .await
}
#[tauri::command]
pub(crate) async fn aede_artwork(
    version: u32,
    reference: String,
    kind: String,
    expected_session: Option<String>,
    original: Option<bool>,
    state: State<'_, Aede>,
) -> Result<tauri::ipc::Response, String> {
    bridge(version)?;
    let original = original.unwrap_or(false);
    if original && expected_session.is_none() {
        return Err("Session remplacée ou déconnectée. Reconnectez-vous.".into());
    }
    let (origin, reference) = phemios_core::federation::resolve(&reference)?;
    let state = state.owner(origin);
    // Capture before the client: even a guest cache read must not outlive a later child login.
    let generation = state.generation.clone();
    let ticket = generation.load(std::sync::atomic::Ordering::SeqCst);
    let sessions = state.session.clone();
    let cache = state.cache.clone();
    let session = sessions
        .lock()
        .map_err(|_| "Session native indisponible.".to_string())?
        .clone();
    // Contributors can be present in the scoped credits but absent from the
    // artist snapshot. Only Aède's live projection may authorize this image.
    if kind == "contributor-portrait" {
        let client = session.ok_or("Connectez-vous à Aède pour afficher ce portrait.")?;
        let expected_session =
            expected_session.ok_or("Session remplacée ou déconnectée. Reconnectez-vous.")?;
        return blocking(move || {
            let admitted = || {
                crate::sessions::scoped_dispatch(
                    &sessions,
                    &generation,
                    Some(&expected_session),
                    &client,
                    || Ok(()),
                )
            };
            admitted()?;
            let bytes = if original {
                client.original_artwork_admitted(&reference, &kind, admitted)?
            } else {
                client.artwork_admitted(&reference, &kind, admitted)?
            };
            crate::sessions::scoped_dispatch(
                &sessions,
                &generation,
                Some(&expected_session),
                &client,
                || Ok(tauri::ipc::Response::new(bytes)),
            )
        })
        .await;
    }
    let snapshot = state
        .snapshot
        .lock()
        .map_err(|_| "Cache natif indisponible.".to_string())?
        .clone()
        .ok_or("Synchronisez le catalogue avant les images.")?;
    let bytes = blocking(move || {
        let image_revision = if original {
            None
        } else {
            Some(cache.image_revision()?)
        };
        crate::sessions::generation_dispatch(&sessions, &generation, ticket, || {
            let current = || {
                if original {
                    let client = session
                        .as_ref()
                        .ok_or("Connectez-vous à Aède pour afficher l’image originale.")?;
                    crate::sessions::scoped_dispatch(
                        &sessions,
                        &generation,
                        expected_session.as_deref(),
                        client,
                        || Ok(()),
                    )
                } else {
                    crate::sessions::with_generation(&sessions, &generation, ticket, || Ok(()))
                }
            };
            current()?;
            if let Some(client) = &session {
                crate::snapshots::admit_artwork(client, &snapshot, &reference, current)?;
            }
            if !original
                && let Some(bytes) =
                    crate::sessions::with_generation(&sessions, &generation, ticket, || {
                        cache.image(&snapshot, &reference, &kind)
                    })?
            {
                return Ok(bytes);
            }
            let client = session
                .as_ref()
                .ok_or("Cette image n’a pas encore été mise en cache. Connectez-vous à Aède.")?;
            let account = client.account();
            if snapshot["server"] != account["server"]
                || snapshot["accountId"] != account["account"]["id"]
            {
                return Err("Synchronisez le compte connecté avant ses images.".into());
            }
            let bytes = if let Some(revision) = image_revision {
                let bytes = client.artwork_admitted(&reference, &kind, current)?;
                crate::sessions::with_generation(&sessions, &generation, ticket, || {
                    cache.save_image_at(&snapshot, &reference, &kind, &bytes, revision)
                })?;
                bytes
            } else {
                client.original_artwork_admitted(&reference, &kind, current)?
            };
            Ok(bytes)
        })
    })
    .await?;
    crate::sessions::with_generation(&state.session, &state.generation, ticket, || {
        Ok(tauri::ipc::Response::new(bytes))
    })
}

#[tauri::command]
pub(crate) async fn aede_missing_cover(
    version: u32,
    artist: String,
    group: String,
    download: bool,
    expected_session: Option<String>,
    state: State<'_, Aede>,
) -> Result<tauri::ipc::Response, String> {
    bridge(version)?;
    let (origin, artist) = phemios_core::federation::resolve(&artist)?;
    let state = state.owner(origin);
    // Capture before the client: even a guest cache read must not outlive a later child login.
    let generation = state.generation.clone();
    let ticket = match expected_session {
        Some(value) => value
            .parse::<u64>()
            .map_err(|_| "Session native invalide.")?,
        None => generation.load(std::sync::atomic::Ordering::SeqCst),
    };
    let sessions = state.session.clone();
    let cache = state.cache.clone();
    let session = sessions
        .lock()
        .map_err(|_| "Session native indisponible.".to_string())?
        .clone();
    let snapshot = state
        .snapshot
        .lock()
        .map_err(|_| "Cache natif indisponible.".to_string())?
        .clone()
        .ok_or("Synchronisez le catalogue avant les images.")?;
    let bytes = blocking(move || {
        let image_revision = cache.image_revision()?;
        crate::sessions::generation_dispatch(&sessions, &generation, ticket, || {
            let current =
                || crate::sessions::with_generation(&sessions, &generation, ticket, || Ok(()));
            if let Some(client) = &session {
                crate::snapshots::admit_artwork(client, &snapshot, &artist, current)?;
            }
            if group.len() != 36
                || !group.bytes().enumerate().all(|(i, b)| {
                    if [8, 13, 18, 23].contains(&i) {
                        b == b'-'
                    } else {
                        b.is_ascii_hexdigit()
                    }
                })
            {
                return Err("Album manquant Aède invalide.".into());
            }
            let kind = format!("missing-cover:{group}");
            if let Some(bytes) =
                crate::sessions::with_generation(&sessions, &generation, ticket, || {
                    cache.image(&snapshot, &artist, &kind)
                })?
            {
                return Ok(bytes);
            }
            let client = session
                .ok_or("Cette image n’a pas encore été mise en cache. Connectez-vous à Aède.")?;
            let account = client.account();
            if snapshot["server"] != account["server"]
                || snapshot["accountId"] != account["account"]["id"]
            {
                return Err("Synchronisez le compte connecté avant ses images.".into());
            }
            let bytes = client.missing_cover(&artist, &group, download)?;
            if !bytes.is_empty() {
                crate::sessions::with_generation(&sessions, &generation, ticket, || {
                    cache.save_image_at(&snapshot, &artist, &kind, &bytes, image_revision)
                })?;
            }
            Ok(bytes)
        })
    })
    .await?;
    crate::sessions::with_generation(&state.session, &state.generation, ticket, || {
        Ok(tauri::ipc::Response::new(bytes))
    })
}

#[tauri::command]
pub(crate) async fn aede_download(
    version: u32,
    id: String,
    source: Option<String>,
    expected_session: Option<String>,
    state: State<'_, Aede>,
) -> Result<String, String> {
    bridge(version)?;
    let ticket = expected_session.ok_or("Session invalide.")?;
    let owner = state.owner(self::source(source.as_deref())?);
    let client = client(owner)?;
    let session = owner.session.clone();
    let generation = owner.generation.clone();
    let folder = state.downloads.clone();
    blocking(move || {
        crate::sessions::scoped_dispatch(&session, &generation, Some(&ticket), &client, || {
            let library_file = id.starts_with("m3u-file-");
            let route = if library_file { "m3u-files" } else { "m3u" };
            let response = client.request_admitted(
                "GET",
                &format!("/api/me/v1/{route}/{id}"),
                &[],
                None,
                || {
                    crate::sessions::with_current(
                        &session,
                        &generation,
                        &ticket,
                        &client,
                        || Ok(()),
                    )
                },
            )?;
            crate::sessions::with_current(&session, &generation, &ticket, &client, || {
                let path = if library_file {
                    phemios_core::download::publish_library_m3u(&folder, &id, &response)?
                } else {
                    phemios_core::download::publish(&folder, &id, &response)?
                };
                Ok(path.to_string_lossy().into_owned())
            })
        })
    })
    .await
}

#[tauri::command]
pub(crate) async fn aede_open_booklet(
    version: u32,
    reference: String,
    id: String,
    expected_session: Option<String>,
    state: State<'_, Aede>,
) -> Result<(), String> {
    bridge(version)?;
    let ticket = expected_session.ok_or("Session invalide.")?;
    let (origin, reference) = phemios_core::federation::resolve(&reference)?;
    let owner = state.owner(origin);
    let client = client(owner)?;
    let session = owner.session.clone();
    let generation = owner.generation.clone();
    let cache = owner.cache.clone();
    let revision = cache.revision();
    blocking(move || {
        crate::sessions::scoped_dispatch(&session, &generation, Some(&ticket), &client, || {
            let bytes = client.booklet_admitted(&reference, &id, || {
                crate::sessions::with_current(&session, &generation, &ticket, &client, || Ok(()))
            })?;
            crate::sessions::with_current(&session, &generation, &ticket, &client, || {
                cache.open_booklet(&client.account(), &reference, &id, &bytes, revision)
            })
        })
    })
    .await
}

#[tauri::command]
pub(crate) async fn aede_download_analysis(
    version: u32,
    reference: String,
    state: State<'_, Aede>,
) -> Result<String, String> {
    bridge(version)?;
    let (origin, reference) = phemios_core::federation::resolve(&reference)?;
    let client = client(state.owner(origin))?;
    let session = state.owner(origin).session.clone();
    let folder = state.downloads.clone();
    blocking(move || {
        let response = client.request_admitted(
            "GET",
            "/api/v1/analysis/report",
            &[("ref", reference.as_str())],
            None,
            || crate::sessions::dispatch(&session, &client, || Ok(())),
        )?;
        let path = phemios_core::download::publish_analysis(&folder, &reference, &response)?;
        Ok(path.to_string_lossy().into_owned())
    })
    .await
}

#[tauri::command]
pub(crate) async fn aede_download_spectrum(
    version: u32,
    reference: String,
    state: State<'_, Aede>,
) -> Result<String, String> {
    bridge(version)?;
    let (origin, reference) = phemios_core::federation::resolve(&reference)?;
    let client = client(state.owner(origin))?;
    let session = state.owner(origin).session.clone();
    let folder = state.downloads.clone();
    blocking(move || {
        let bytes = client.spectrum_download_admitted(&reference, || {
            crate::sessions::dispatch(&session, &client, || Ok(()))
        })?;
        let path = phemios_core::download::publish_spectrum(&folder, &reference, &bytes)?;
        Ok(path.to_string_lossy().into_owned())
    })
    .await
}

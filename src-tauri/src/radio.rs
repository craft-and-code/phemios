//! Narrow explicit directory commands with no Aède session or arbitrary proxy URL.
use serde_json::Value;
use std::sync::{Arc, Mutex};
use tauri::State;
#[derive(Default)]
pub(crate) struct Radio {
    directory: Arc<Mutex<phemios_core::radio::Directory>>,
    resolved: Mutex<std::collections::VecDeque<(String, String)>>,
    probing: Arc<Mutex<()>>,
    headlines: Arc<Mutex<()>>,
}
async fn run(
    state: &Radio,
    version: u32,
    operation: impl FnOnce(&mut phemios_core::radio::Directory) -> Result<Value, String>
    + Send
    + 'static,
) -> Result<Value, String> {
    crate::aede::bridge(version)?;
    let directory = state.directory.clone();
    crate::aede::blocking(move || {
        // Network requests own a clone; statistics cannot block station resolution or search.
        let mut client = directory
            .lock()
            .map_err(|_| "Annuaire radio indisponible.")?
            .clone();
        let reply = operation(&mut client);
        *directory
            .lock()
            .map_err(|_| "Annuaire radio indisponible.")? = client;
        reply
    })
    .await
}
#[tauri::command]
pub(crate) async fn radio_search(
    version: u32,
    name: String,
    country: String,
    tag: String,
    offset: u32,
    secure_only: bool,
    state: State<'_, Radio>,
) -> Result<Value, String> {
    run(&state, version, move |directory| {
        directory.search(&name, &country, &tag, offset, secure_only)
    })
    .await
}
#[tauri::command]
pub(crate) async fn radio_statistics(
    version: u32,
    state: State<'_, Radio>,
) -> Result<Value, String> {
    run(&state, version, |directory| directory.statistics()).await
}
#[tauri::command]
pub(crate) async fn radio_resolve(
    version: u32,
    uuid: String,
    fresh: Option<bool>,
    state: State<'_, Radio>,
) -> Result<Value, String> {
    crate::aede::bridge(version)?;
    let cached = if fresh.unwrap_or(false) {
        None
    } else {
        state
            .directory
            .lock()
            .map_err(|_| "Annuaire radio indisponible.")?
            .cached_stream(&uuid)
    };
    let reply = if let Some(reply) = cached {
        let mut directory = state
            .directory
            .lock()
            .map_err(|_| "Annuaire radio indisponible.")?
            .clone();
        let clicked = uuid.clone();
        // The documented provider click still occurs for every explicit start, off the audio path.
        tauri::async_runtime::spawn_blocking(move || {
            let started = std::time::Instant::now();
            let outcome = directory.resolve(&clicked);
            phemios_core::diagnostics::ipc(
                "radio_directory_click",
                if outcome.is_ok() { "ok" } else { "error" },
                started.elapsed().as_millis() as u64,
            );
        });
        reply
    } else {
        run(&state, version, {
            let uuid = uuid.clone();
            move |directory| directory.resolve(&uuid)
        })
        .await?
    };
    if let Some(address) = reply["url"].as_str() {
        let mut resolved = state
            .resolved
            .lock()
            .map_err(|_| "Annuaire radio indisponible.")?;
        resolved.retain(|(id, _)| *id != uuid);
        resolved.push_back((uuid, address.to_owned()));
        if resolved.len() > 8 {
            resolved.pop_front();
        }
    }
    Ok(reply)
}

#[tauri::command]
pub(crate) async fn radio_image(
    version: u32,
    uuid: String,
    state: State<'_, Radio>,
) -> Result<tauri::ipc::Response, String> {
    crate::aede::bridge(version)?;
    let directory = state.directory.clone();
    crate::aede::blocking(move || {
        let mut client = directory
            .lock()
            .map_err(|_| "Annuaire radio indisponible.")?
            .clone();
        client.image(&uuid).map(tauri::ipc::Response::new)
    })
    .await
}

/// Sample the title only for a station already resolved by the public directory.
#[tauri::command]
pub(crate) async fn radio_now_playing(
    version: u32,
    uuid: String,
    state: State<'_, Radio>,
) -> Result<Option<String>, String> {
    probe_station(
        version,
        uuid,
        state,
        phemios_core::radio::radio_stream_title,
    )
    .await
}

/// Read current broadcast facts independently of the audio connection.
#[tauri::command]
pub(crate) async fn radio_current_track(
    version: u32,
    uuid: String,
    state: State<'_, Radio>,
) -> Result<Option<Value>, String> {
    probe_station(version, uuid, state, |address| {
        let track = phemios_core::radio::radio_current_track(address)?;
        Some(serde_json::json!({
            "title": track.title,
            "artist": track.artist,
            "album": track.album,
            "durationSeconds": track.duration_seconds,
            "source": track.source,
        }))
    })
    .await
}

async fn probe_station<T: Send + 'static>(
    version: u32,
    uuid: String,
    state: State<'_, Radio>,
    read: fn(&str) -> Option<T>,
) -> Result<Option<T>, String> {
    crate::aede::bridge(version)?;
    let address = state
        .resolved
        .lock()
        .map_err(|_| "Annuaire radio indisponible.")?
        .iter()
        .find(|(id, _)| *id == uuid)
        .map(|(_, address)| address.clone());
    let Some(address) = address else {
        return Ok(None);
    };
    let probing = state.probing.clone();
    crate::aede::blocking(move || {
        let Ok(_slot) = probing.try_lock() else {
            return Ok(None);
        };
        Ok(read(&address))
    })
    .await
}

/// Read a fixed headline feed on a worker independent of station resolution and podcasts.
#[tauri::command]
pub(crate) async fn radio_headlines(
    version: u32,
    country: String,
    language: String,
    query: Option<String>,
    state: State<'_, Radio>,
) -> Result<String, String> {
    crate::aede::bridge(version)?;
    let gate = state.headlines.clone();
    crate::aede::blocking(move || {
        let _slot = gate
            .try_lock()
            .map_err(|_| "Les actualités sont déjà en cours de chargement.")?;
        phemios_core::radio::radio_headlines_feed(&country, &language, query.as_deref())
    })
    .await
}

/// Radio artwork matching uses a separate bounded public client outside the stream worker.
#[tauri::command]
pub(crate) async fn radio_store_listing(
    version: u32,
    artist: String,
    title: String,
    album: String,
    country: String,
) -> Result<Option<Value>, String> {
    crate::aede::bridge(version)?;
    static CLIENT: std::sync::OnceLock<std::sync::Mutex<phemios_core::podcast::FeedClient>> =
        std::sync::OnceLock::new();
    crate::aede::blocking(move || {
        let mut client = CLIENT
            .get_or_init(Default::default)
            .try_lock()
            .map_err(|_| "Recherche iTunes en cours.")?;
        client.song_listing(&artist, &title, &album, &country)
    })
    .await
}

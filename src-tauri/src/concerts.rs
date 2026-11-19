//! Public event-directory access with a device-private provider key and no Aède session.
use std::sync::{Arc, Mutex};
use tauri::State;
#[derive(Default)]
pub(crate) struct Concerts(pub(crate) Arc<Mutex<phemios_core::concerts::Directory>>);
#[tauri::command]
pub(crate) async fn concerts_config(
    version: u32,
    key: Option<String>,
    remove: bool,
    aede: State<'_, crate::aede::Aede>,
) -> Result<serde_json::Value, String> {
    crate::aede::bridge(version)?;
    let engine = aede.engine.clone();
    crate::aede::blocking(move || {
        let engine = engine.lock().map_err(|_| "Configuration occupée.")?;
        engine.configure_concerts(key.as_deref(), remove)
    })
    .await
}

#[tauri::command]
pub(crate) async fn ticketmaster_config(
    version: u32,
    key: Option<String>,
    remove: bool,
    aede: State<'_, crate::aede::Aede>,
) -> Result<serde_json::Value, String> {
    crate::aede::bridge(version)?;
    let engine = aede.engine.clone();
    crate::aede::blocking(move || {
        engine
            .lock()
            .map_err(|_| "Configuration occupée.")?
            .configure_ticketmaster(key.as_deref(), remove)
    })
    .await
}

#[tauri::command]
pub(crate) async fn concerts_events(
    version: u32,
    artist: Option<String>,
    page: u32,
    location: Option<[f64; 2]>,
    provider: Option<String>,
    state: State<'_, Concerts>,
    aede: State<'_, crate::aede::Aede>,
) -> Result<serde_json::Value, String> {
    crate::aede::bridge(version)?;
    let directory = state.0.clone();
    let engine = aede.engine.clone();
    crate::aede::blocking(move || {
        let provider = provider.as_deref().unwrap_or("jambase");
        match (provider, artist.as_deref(), location, page) {
            ("ticketmaster", None, Some(position), 0) => {
                let key = engine
                    .lock()
                    .map_err(|_| "Configuration occupée.")?
                    .ticketmaster_key()?
                    .ok_or("Renseignez une clé Ticketmaster pour rechercher les concerts.")?;
                return phemios_core::concerts::ticketmaster_events(&key, position);
            }
            ("jambase", Some(_), None, _) | ("jambase", None, Some(_), 0) => {}
            _ => return Err("Recherche de concerts invalide.".into()),
        }
        let mut directory = directory
            .try_lock()
            .map_err(|_| "Une recherche de concerts est déjà en cours.")?;
        let (key, mut budget) = {
            let engine = engine.lock().map_err(|_| "Configuration occupée.")?;
            (
                engine
                    .concert_key()?
                    .ok_or("Renseignez une clé JamBase pour rechercher les concerts.")?,
                engine.concert_budget()?,
            )
        };
        if let Some(position) = location {
            directory.nearby(&key, position, &mut budget)
        } else if let Some(artist) = artist {
            directory.events(&key, &artist, page, &mut budget)
        } else {
            Err("Recherche de concerts invalide.".into())
        }
    })
    .await
}

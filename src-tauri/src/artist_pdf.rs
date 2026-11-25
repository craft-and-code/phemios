//! Explicit private artist-report download under the captured native source/account.
use crate::aede::{Aede, blocking, bridge, client};
use tauri::State;

#[derive(Default)]
pub(crate) struct ArtistPhotos(
    pub(crate) std::sync::Arc<std::sync::Mutex<phemios_core::artist_photos::Client>>,
);

#[tauri::command]
pub(crate) async fn artist_pdf_download(
    version: u32,
    reference: String,
    expected_session: String,
    bytes: Vec<u8>,
    state: State<'_, Aede>,
) -> Result<String, String> {
    bridge(version)?;
    if bytes.len() > 32 * 1024 * 1024 {
        return Err("Fiche PDF invalide ou trop volumineuse.".into());
    }
    let (source, reference) = phemios_core::federation::resolve(&reference)?;
    if !reference.starts_with("artist:") {
        return Err("Référence d’artiste invalide.".into());
    }
    let owner = state.owner(source);
    let client = client(owner)?;
    let held = owner.session.clone();
    let generation = owner.generation.clone();
    let folder = state.downloads.clone();
    blocking(move || {
        crate::sessions::scoped_dispatch(
            &held,
            &generation,
            Some(&expected_session),
            &client,
            || {
                let current = || {
                    crate::sessions::with_current(
                        &held,
                        &generation,
                        &expected_session,
                        &client,
                        || Ok(()),
                    )
                };
                let detail = client.request_admitted(
                    "GET",
                    "/api/v1/artist",
                    &[("ref", &reference)],
                    None,
                    current,
                )?;
                crate::sessions::with_current(
                    &held,
                    &generation,
                    &expected_session,
                    &client,
                    || {
                        phemios_core::download::publish_artist_pdf(
                            &folder, &reference, &detail, &bytes,
                        )
                        .map(|path| path.to_string_lossy().into_owned())
                    },
                )
            },
        )
    })
    .await
}

/// Explicit photo search retains the requesting Aède login; service keys never enter the WebView.
#[tauri::command]
pub(crate) async fn artist_pdf_photos(
    version: u32,
    reference: String,
    expected_session: String,
    wiki_language: Option<String>,
    wiki_title: Option<String>,
    state: State<'_, Aede>,
    photos: State<'_, ArtistPhotos>,
) -> Result<serde_json::Value, String> {
    bridge(version)?;
    let (source, reference) = phemios_core::federation::resolve(&reference)?;
    if !reference.starts_with("artist:") || wiki_language.is_some() != wiki_title.is_some() {
        return Err("Référence d’artiste invalide.".into());
    }
    let owner = state.owner(source);
    let client = client(owner)?;
    let held = owner.session.clone();
    let generation = owner.generation.clone();
    let engine = state.engine.clone();
    let photos = photos.0.clone();
    blocking(move || {
        let current = || {
            crate::sessions::with_current(&held, &generation, &expected_session, &client, || Ok(()))
        };
        current()?;
        let detail = client.request_admitted(
            "GET",
            "/api/v1/artist",
            &[("ref", &reference)],
            None,
            current,
        )?;
        let key = engine
            .lock()
            .ok()
            .and_then(|engine| engine.fetch_keys().ok())
            .and_then(|keys| keys["fanart"].as_str().map(str::to_owned));
        let wiki = wiki_language.as_deref().zip(wiki_title.as_deref());
        let photos = photos
            .try_lock()
            .map_err(|_| "Une recherche de photos est déjà en cours. Réessayez dans un instant.")?;
        photos.collect(detail["mbid"].as_str(), wiki, key.as_deref(), current)
    })
    .await
}

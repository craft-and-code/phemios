//! Explicit private artist-report download under the captured native source/account.
use crate::aede::{Aede, blocking, bridge, client};
use tauri::State;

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

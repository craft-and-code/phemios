//! Opaque video selections scoped to their original Aède login and main WebView.
use crate::{aede, sessions};
use phemios_core::federation::{self, Source};
use std::{
    collections::VecDeque,
    sync::{Arc, Mutex},
};
use tauri::http::{HeaderValue, Method, Request, Response, StatusCode, header};
use tauri::{Manager, State, UriSchemeContext, UriSchemeResponder, Wry};

#[cfg(all(
    feature = "video-gstreamer",
    any(target_os = "macos", target_os = "windows", target_os = "linux")
))]
#[path = "album_video_gstreamer.rs"]
mod compatibility;
#[path = "album_video_ranges.rs"]
mod ranges;

#[derive(Clone)]
struct Selection {
    key: String,
    source: Source,
    reference: String,
    id: String,
    ticket: String,
    ranges: Arc<ranges::RangeCache>,
    #[cfg(all(
        feature = "video-gstreamer",
        any(target_os = "macos", target_os = "windows", target_os = "linux")
    ))]
    prepared: Arc<std::sync::OnceLock<compatibility::Preview>>,
}

#[derive(Default)]
pub(crate) struct VideoGrant {
    selections: Mutex<VecDeque<Selection>>,
    #[cfg(all(
        feature = "video-gstreamer",
        any(target_os = "macos", target_os = "windows", target_os = "linux")
    ))]
    transcoder: Mutex<()>,
}

impl VideoGrant {
    fn get(&self, key: &str) -> Result<Selection, String> {
        self.selections
            .lock()
            .map_err(|_| "Lecteur vidéo indisponible.")?
            .iter()
            .find(|value| value.key == key)
            .cloned()
            .ok_or_else(|| "Lecture vidéo terminée.".into())
    }
}

#[tauri::command]
pub(crate) fn album_video_open(
    version: u32,
    reference: String,
    id: String,
    expected_session: String,
    state: State<'_, aede::Aede>,
    grant: State<'_, VideoGrant>,
) -> Result<String, String> {
    aede::bridge(version)?;
    let (source, reference) = federation::resolve(&reference)?;
    if !reference.starts_with("release:")
        || reference.len() > 16 * 1024
        || id.len() != 16
        || !id.bytes().all(|byte| byte.is_ascii_hexdigit())
    {
        return Err("Sélection vidéo invalide.".into());
    }
    let owner = state.owner(source);
    let client = aede::client(owner)?;
    let mut random = [0; 16];
    phemios_core::transfer_random(&mut random)?;
    let key = random
        .iter()
        .map(|v| format!("{v:02x}"))
        .collect::<String>();
    sessions::with_current(
        &owner.session,
        &owner.generation,
        &expected_session,
        &client,
        || {
            let mut selections = grant
                .selections
                .lock()
                .map_err(|_| "Lecteur vidéo indisponible.")?;
            if selections.len() >= 8 {
                selections.pop_front();
            }
            selections.push_back(Selection {
                key: key.clone(),
                source,
                reference,
                id,
                ticket: expected_session.clone(),
                ranges: Arc::default(),
                #[cfg(all(
                    feature = "video-gstreamer",
                    any(target_os = "macos", target_os = "windows", target_os = "linux")
                ))]
                prepared: Arc::default(),
            });
            Ok(key)
        },
    )
}

#[tauri::command]
pub(crate) fn album_video_close(
    version: u32,
    key: String,
    grant: State<'_, VideoGrant>,
) -> Result<(), String> {
    aede::bridge(version)?;
    let mut selection = grant
        .selections
        .lock()
        .map_err(|_| "Lecteur vidéo indisponible.")?;
    selection.retain(|value| value.key != key);
    Ok(())
}

/// Prepare a private compatibility copy of an already admitted original.
#[tauri::command]
pub(crate) async fn album_video_prepare(
    version: u32,
    key: String,
    app: tauri::AppHandle,
) -> Result<(), String> {
    aede::bridge(version)?;
    #[cfg(all(
        feature = "video-gstreamer",
        any(target_os = "macos", target_os = "windows", target_os = "linux")
    ))]
    return aede::blocking(move || {
        let grants = app.state::<VideoGrant>();
        let selection = grants.get(&key)?;
        let state = app.state::<aede::Aede>();
        let owner = state.owner(selection.source);
        let client = aede::client(owner)?;
        let current = || {
            grants.get(&key)?;
            sessions::with_current(
                &owner.session,
                &owner.generation,
                &selection.ticket,
                &client,
                || Ok(()),
            )
        };
        let _worker = loop {
            current()?;
            match grants.transcoder.try_lock() {
                Ok(worker) => break worker,
                Err(std::sync::TryLockError::WouldBlock) => {
                    std::thread::sleep(std::time::Duration::from_millis(100));
                }
                Err(_) => return Err("GStreamer est indisponible.".into()),
            }
        };
        if selection.prepared.get().is_some() {
            return Ok(());
        }
        let preview = compatibility::prepare(current, |range| {
            client.video_range_admitted(&selection.reference, &selection.id, range, current)
        })?;
        current()?;
        selection
            .prepared
            .set(preview)
            .map_err(|_| "GStreamer est indisponible.".into())
    })
    .await;
    #[cfg(not(all(
        feature = "video-gstreamer",
        any(target_os = "macos", target_os = "windows", target_os = "linux")
    )))]
    {
        let _ = (key, app);
        Err("GStreamer est indisponible.".into())
    }
}

pub(crate) fn respond(
    context: UriSchemeContext<'_, Wry>,
    request: Request<Vec<u8>>,
    responder: UriSchemeResponder,
) {
    let app = context.app_handle().clone();
    let key = request
        .uri()
        .path()
        .strip_prefix('/')
        .and_then(|path| path.split_once('.'))
        .filter(|(_, suffix)| {
            (2..=6).contains(&suffix.len()) && suffix.bytes().all(|c| c.is_ascii_alphanumeric())
        })
        .map(|(key, _)| key)
        .unwrap_or_default()
        .to_owned();
    if context.webview_label() != "main"
        || request.method() != Method::GET
        || request.uri().query().is_some()
        || key.len() != 32
        || !key.bytes().all(|value| value.is_ascii_hexdigit())
        || request.headers().get_all(header::RANGE).iter().count() > 1
    {
        let mut response = Response::new(Vec::<u8>::new());
        *response.status_mut() = StatusCode::NOT_FOUND;
        responder.respond(response);
        return;
    }
    let origin = request
        .headers()
        .get(header::ORIGIN)
        .filter(|value| {
            let Ok(origin) = value.to_str() else {
                return false;
            };
            matches!(
                origin,
                "tauri://localhost" | "http://tauri.localhost" | "https://tauri.localhost"
            ) || (cfg!(debug_assertions)
                && app
                    .config()
                    .build
                    .dev_url
                    .as_ref()
                    .is_some_and(|url| url.origin().ascii_serialization() == origin))
        })
        .cloned();
    let range = request
        .headers()
        .get(header::RANGE)
        .cloned()
        .unwrap_or_else(|| HeaderValue::from_static("bytes=0-"));
    tauri::async_runtime::spawn(async move {
        let response = aede::blocking(move || {
            let grant = app.state::<VideoGrant>();
            let selection = grant.get(&key)?;
            let state = app.state::<aede::Aede>();
            let owner = state.owner(selection.source);
            let client = aede::client(owner)?;
            let current = || {
                grant.get(&key)?;
                sessions::with_current(
                    &owner.session,
                    &owner.generation,
                    &selection.ticket,
                    &client,
                    || Ok(()),
                )
            };
            current()?;
            #[cfg(all(
                feature = "video-gstreamer",
                any(target_os = "macos", target_os = "windows", target_os = "linux")
            ))]
            if let Some(preview) = selection.prepared.get() {
                // Conversion is scoped to the same original and its current server policy.
                let reply = selection.ranges.read(&range, |range| {
                    client.video_range_admitted(
                        &selection.reference,
                        &selection.id,
                        &HeaderValue::from_static("bytes=0-0"),
                        current,
                    )?;
                    preview.read(range)
                })?;
                current()?;
                return Ok(reply);
            }
            let response = selection.ranges.read(&range, |range| {
                client.video_range_admitted(&selection.reference, &selection.id, range, current)
            })?;
            current()?;
            Ok(response)
        })
        .await;
        let response = response.map(|mut response| {
            if let Some(origin) = origin {
                response
                    .headers_mut()
                    .insert(header::ACCESS_CONTROL_ALLOW_ORIGIN, origin);
            }
            response
        });
        responder.respond(response.unwrap_or_else(|_| {
            let mut response = Response::new(Vec::new());
            *response.status_mut() = StatusCode::NOT_FOUND;
            response
        }));
    });
}

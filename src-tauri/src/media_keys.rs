//! Publish the real transport to macOS and route its commands through the main window.
use std::{ffi::CString, sync::Mutex};
use tauri::{AppHandle, ipc::Channel};

static LISTENER: Mutex<Option<Channel<&'static str>>> = Mutex::new(None);

unsafe extern "C" {
    fn phemios_media_keys_install(handler: extern "C" fn(u8) -> bool);
    fn phemios_media_keys_update(title: *const std::ffi::c_char, playing: bool, can_resume: bool);
}

extern "C" fn dispatch(action: u8) -> bool {
    let Some(action) = ["toggle", "play", "pause", "next", "previous", "stop"]
        .get(usize::from(action))
        .copied()
    else {
        return false;
    };
    let channel = LISTENER.lock().ok().and_then(|owner| owner.clone());
    channel.is_some_and(|channel| channel.send(action).is_ok())
}

pub(crate) fn install() {
    // Tauri calls setup on the main thread. The function pointer lives for the process lifetime.
    unsafe { phemios_media_keys_install(dispatch) };
}

#[tauri::command]
pub(crate) fn media_keys_listen(
    version: u32,
    channel: Channel<&'static str>,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    *LISTENER
        .lock()
        .map_err(|_| "Commandes multimédias indisponibles.")? = Some(channel);
    Ok(())
}

#[tauri::command]
pub(crate) fn media_keys_update(
    version: u32,
    title: Option<String>,
    playing: bool,
    can_resume: Option<bool>,
    app: AppHandle,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    let title = title
        .map(|name| {
            CString::new(
                name.chars()
                    .filter(|ch| !ch.is_control())
                    .take(256)
                    .collect::<String>(),
            )
        })
        .transpose()
        .map_err(|_| "Titre multimédia invalide.")?;
    app.run_on_main_thread(move || {
        // MediaPlayer copies the title during this call. The CString outlives the call.
        unsafe {
            phemios_media_keys_update(
                title
                    .as_ref()
                    .map_or(std::ptr::null(), |name| name.as_ptr()),
                playing,
                can_resume.unwrap_or(false),
            );
        }
    })
    .map_err(|error| error.to_string())
}

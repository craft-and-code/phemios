//! A user-initiated macOS microphone session independent of the playback actor.
use serde_json::{Value, json};
use std::ffi::{CStr, c_char, c_void};
use tauri::ipc::Channel;

unsafe extern "C" {
    fn phemios_recognition_available() -> bool;
    fn phemios_recognition_symbol() -> *const c_char;
    fn phemios_recognition_start(
        request_id: u32,
        context: *mut c_void,
        reply: extern "C" fn(*mut c_void, *const c_char),
    ) -> bool;
    fn phemios_recognition_cancel(request_id: u32);
}

pub(crate) fn available() -> bool {
    // SAFETY: reads the system version only.
    unsafe { phemios_recognition_available() }
}

pub(crate) fn symbol() -> Option<String> {
    // SAFETY: AppKit returns null or a live UTF-8 string owned by the platform bridge.
    let data = unsafe { phemios_recognition_symbol() };
    if data.is_null() {
        return None;
    }
    let base64 = unsafe { CStr::from_ptr(data) }.to_str().ok()?;
    Some(format!("data:image/png;base64,{base64}"))
}

extern "C" fn complete(context: *mut c_void, response: *const c_char) {
    // SAFETY: the native session returns the Box exactly once, with a live C string or null.
    let channel = unsafe { Box::from_raw(context.cast::<Channel<Value>>()) };
    let outcome = if response.is_null() {
        None
    } else {
        serde_json::from_slice(unsafe { CStr::from_ptr(response) }.to_bytes()).ok()
    };
    let _ = channel.send(outcome.unwrap_or_else(|| json!({"status": "service_error"})));
}

// Keep both commands synchronous so Tauri dispatches them on the main thread in order.
#[tauri::command]
pub(crate) fn recognition_start(
    version: u32,
    request_id: u32,
    result: Channel<Value>,
    window: tauri::Window,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    if window.label() != "main" || !available() {
        return Err("recognition_unavailable".into());
    }
    let context = Box::into_raw(Box::new(result));
    // SAFETY: ARC owns the native session and takes the pointer only if it returns true.
    if unsafe { phemios_recognition_start(request_id, context.cast(), complete) } {
        return Ok(());
    }
    unsafe { drop(Box::from_raw(context)) };
    Err("recognition_busy".into())
}

#[tauri::command]
pub(crate) fn recognition_cancel(
    version: u32,
    request_id: u32,
    window: tauri::Window,
) -> Result<(), String> {
    crate::aede::bridge(version)?;
    if window.label() == "main" {
        // SAFETY: only the active request with this ID can be cancelled.
        unsafe { phemios_recognition_cancel(request_id) };
    }
    Ok(())
}

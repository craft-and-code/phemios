//! Narrow binding to the macOS bar in `controls.m`. Other systems keep the window without a bar.
use phemios_dvd::{
    Snapshot,
    controls::{Event, Presentation, bar_visible, menu},
};
use std::sync::{Mutex, mpsc};
use std::time::Duration;

static INPUT: Mutex<Option<mpsc::SyncSender<Event>>> = Mutex::new(None);

#[repr(C)]
struct View {
    paused: bool,
    menu: bool,
    french: bool,
    ready: bool,
    position: i64,
    duration: i64,
    chapter: i32,
    chapters: i32,
    volume: f64,
}

unsafe extern "C" {
    fn phemios_dvd_controls_open(view: *mut std::ffi::c_void);
    fn phemios_dvd_controls_update(state: View);
    fn phemios_dvd_controls_close();
}

#[unsafe(no_mangle)]
extern "C" fn phemios_dvd_input(event: i32, value: f64) {
    let event = match event {
        0 => Event::Space,
        1 => Event::Left,
        2 => Event::Right,
        3 => Event::Up,
        4 => Event::Down,
        5 => Event::Enter,
        6 => Event::PreviousChapter,
        7 => Event::NextChapter,
        8 => Event::SeekTo(value as i64),
        9 => Event::Volume(value),
        _ => return,
    };
    // A full queue drops input instead of blocking the window's main thread.
    if let Ok(input) = INPUT.lock()
        && let Some(input) = input.as_ref()
    {
        let _ = input.try_send(event);
    }
}

#[unsafe(no_mangle)]
extern "C" fn phemios_dvd_bar_visible(menu: bool, paused: bool, in_use: bool, idle: f64) -> bool {
    bar_visible(
        menu,
        paused,
        in_use,
        Duration::try_from_secs_f64(idle).unwrap_or_default(),
    )
}

/// Attach the bar to the video window's own view, on the main thread.
pub fn open(view: usize) -> mpsc::Receiver<Event> {
    let (send, receive) = mpsc::sync_channel(16);
    if let Ok(mut input) = INPUT.lock() {
        *input = Some(send);
    }
    // SAFETY: setup runs on the main thread with the live NSView of this process's only window.
    unsafe { phemios_dvd_controls_open(view as *mut _) };
    receive
}

pub fn update(state: &Snapshot, shown: Presentation) {
    let view = View {
        paused: state.status == "paused",
        menu: menu(state),
        french: shown.french,
        ready: matches!(state.status.as_str(), "playing" | "paused"),
        position: state.position_ms,
        duration: state.duration_ms,
        chapter: state.chapter,
        chapters: state.chapters,
        volume: shown.volume,
    };
    // SAFETY: the value is copied and applied on the main queue.
    unsafe { phemios_dvd_controls_update(view) };
}

pub fn close() {
    // SAFETY: closing is queued on the main thread and tolerates a missing bar.
    unsafe { phemios_dvd_controls_close() };
}

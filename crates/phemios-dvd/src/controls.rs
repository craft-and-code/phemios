//! What a key or an on-picture control asks for. Phémios decides whether to do it.
use crate::Snapshot;
use serde::{Deserialize, Serialize};
use std::time::{Duration, Instant};

/// One finite request from the video window. It names no source, account or audio device.
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case", deny_unknown_fields)]
pub enum Request {
    /// Resume through the shared audio output.
    Play,
    /// Pause the disc and release that output.
    Pause,
    /// Move to an absolute position of the current title.
    Seek { position_ms: i64 },
    /// Select a zero-based chapter of the current title.
    Chapter { index: i32 },
    /// Operate the disc's own menu.
    Navigate { direction: u32 },
    /// Set the shared output volume, from 0 to 1.
    Volume { value: f64 },
}

/// Listener input in the video window, before the disc's state gives it a meaning.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Event {
    Space,
    Left,
    Right,
    Up,
    Down,
    Enter,
    PreviousChapter,
    NextChapter,
    SeekTo(i64),
    Volume(f64),
}

/// Language and volume owned by Phémios and shown on the picture.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Presentation {
    pub french: bool,
    pub volume: f64,
}

const STEP_MS: i64 = 10_000;
/// A confirmed position can lag behind repeated key presses for about this long.
const SETTLE: Duration = Duration::from_millis(1_500);
/// The bar and the pointer leave the picture after this long without movement.
const IDLE: Duration = Duration::from_secs(3);

/// Title zero and titles without a duration are the disc's own menus. Blu-ray menus never open.
pub fn menu(state: &Snapshot) -> bool {
    state.programmes.is_empty() && (state.title <= 0 || state.duration_ms <= 0)
}

/// Whether the bar covers the picture. Clicks in a disc menu belong to the menu's buttons.
pub fn bar_visible(menu: bool, paused: bool, in_use: bool, idle: Duration) -> bool {
    !menu && (paused || in_use || idle < IDLE)
}

/// Turns input into requests against the latest observed state.
#[derive(Default)]
pub struct Controls {
    target: Option<(i32, i64, Instant)>,
}

impl Controls {
    /// Unavailable actions produce nothing rather than a request that Phémios must refuse.
    pub fn request(&mut self, event: Event, state: &Snapshot, now: Instant) -> Option<Request> {
        if !matches!(state.status.as_str(), "playing" | "paused" | "connecting") {
            return None;
        }
        let menu = menu(state);
        match event {
            Event::Space if state.status == "paused" => Some(Request::Play),
            Event::Space => Some(Request::Pause),
            Event::Enter if menu => Some(Request::Navigate { direction: 0 }),
            Event::Up if menu => Some(Request::Navigate { direction: 1 }),
            Event::Down if menu => Some(Request::Navigate { direction: 2 }),
            Event::Left if menu => Some(Request::Navigate { direction: 3 }),
            Event::Right if menu => Some(Request::Navigate { direction: 4 }),
            Event::Volume(value) if value.is_finite() => Some(Request::Volume {
                value: value.clamp(0., 1.),
            }),
            _ if menu => None,
            Event::Left => Some(self.seek(state, now, -STEP_MS)),
            Event::Right => Some(self.seek(state, now, STEP_MS)),
            Event::SeekTo(position) => {
                self.target = None;
                Some(Request::Seek {
                    position_ms: position.clamp(0, state.duration_ms),
                })
            }
            Event::PreviousChapter if state.chapter > 0 => Some(Request::Chapter {
                index: state.chapter - 1,
            }),
            Event::NextChapter if state.chapter + 1 < state.chapters => Some(Request::Chapter {
                index: state.chapter + 1,
            }),
            _ => None,
        }
    }

    /// Repeated presses add up from the last requested position, not from a late observation.
    fn seek(&mut self, state: &Snapshot, now: Instant, step: i64) -> Request {
        let from = self
            .target
            .filter(|(title, _, at)| *title == state.title && now.duration_since(*at) < SETTLE)
            .map_or(state.position_ms, |(_, position, _)| position);
        let position_ms = (from + step).clamp(0, state.duration_ms);
        self.target = Some((state.title, position_ms, now));
        Request::Seek { position_ms }
    }
}

#[cfg(test)]
#[path = "controls_tests.rs"]
mod tests;

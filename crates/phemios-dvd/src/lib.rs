//! Read-only DVD navigation and Blu-ray folder playback through the libVLC 3 ABI. No JVM.
//! Native handles and callbacks stay on one actor; callers never supply VLC options.
mod api;
mod audio;
mod format;
pub use format::Format;
pub mod controls;
mod disc;
pub use disc::Disc;
mod engine;
mod remote;
mod source;
pub mod wire;
pub use audio::Pcm;
pub use engine::{Choice, Command, Session as NativeSession, Snapshot};
pub use remote::Session;
pub use source::{Source, SourceKind};

//! Read-only DVD navigation through the libVLC 3 ABI. No JVM or Blu-ray entry point.
//! Native handles and callbacks stay on one actor; callers never supply VLC options.
mod api;
mod audio;
mod format;
pub use format::Format;
mod engine;
mod remote;
mod source;
pub mod wire;
pub use audio::Pcm;
pub use engine::{Command, Session as NativeSession, Snapshot};
pub use remote::Session;
pub use source::{Source, SourceKind};

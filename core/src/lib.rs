//! Framework-independent Phémios client policies.
#![warn(missing_docs)]
pub mod cache;
pub mod diagnostics;
pub mod download;
pub mod network;
/// Explicit delivery of a reviewed support ticket to the configured relay.
pub mod support;

/// Current typed IPC contract understood by the web frontend.
pub const BRIDGE_VERSION: u32 = 1;

/// Validate the browser bridge before accepting a future native operation.
pub fn validate_bridge(version: u32) -> Result<(), &'static str> {
    if version == BRIDGE_VERSION {
        Ok(())
    } else {
        Err("Incompatible Phémios desktop bridge. Update the application.")
    }
}

#[cfg(test)]
#[path = "lib_tests.rs"]
mod tests;

#[cfg(target_os = "macos")]
pub mod airplay_pcm;
pub mod media_proxy;
pub mod playback;

pub mod radio;

pub mod federation;
pub mod folder_download;
/// Engine-selected local file handoff under configured library roots.
pub mod library_files;
pub mod local;

/// Shared native service-key request policy.
pub mod enrichment;

/// Read-only discovery of OS-mounted player/card/drive destinations.
pub mod volumes;

pub mod podcast;

/// Explicit LAN control of a separately installed HQPlayer engine.
pub mod hqplayer;

/// Explicit streaming downloads of public podcast enclosures.
pub mod podcast_download;

/// Explicit attributed public encyclopedia retrieval.
pub mod encyclopedia;

/// Validated system-browser handoff for explicit public source links.
pub mod external_links;

mod oauth_loopback;
pub mod qobuz_auth;
pub mod tidal_auth;

/// Explicit upcoming live music claims from a configured public provider.
pub mod concerts;

/// Native account-owned podcast subscriptions and listened evidence.
pub mod podcast_store;
mod private_storage;

/// Account-owned, encrypted device-pairing documents; never exported to the WebView.
pub mod airplay_store;
/// Account-private retained Wikipedia articles.
pub mod article_store;
mod private_documents;

#[cfg(test)]
#[path = "podcast_store_test_support.rs"]
mod private_store_test_support;

pub mod library_documents;
/// Explicit portable backups of account-private podcast and article documents.
pub mod personal_backup;

/// Public local server connection profiles, admitted before certificate trust.
pub mod server_profile;

/// Fill a bounded native-only transfer token without exposing a randomness command to the webview.
pub fn transfer_random(bytes: &mut [u8]) -> Result<(), String> {
    if bytes.len() > 64 {
        return Err("Jeton de transfert invalide.".into());
    }
    getrandom::fill(bytes).map_err(|_| "Générateur de jeton indisponible.".into())
}

pub mod session_cleanup;

/// Optional public MusicBrainz identification of native optical tables of contents.
pub mod cd_metadata;

pub mod window_placement;

pub mod calendar;
pub mod os_alarms;

/// Bounded parallel publication to independently admitted transfer destinations.
pub mod transfer_parallel;

/// Explicit temporary HLS delivery of the application presentation.
pub mod presentation_server;

pub mod mtv_player;

pub mod artist_photos;

/// Account-private opt-in ListenBrainz credential and outgoing-listen service.
pub mod listenbrainz;

/// Private local command relay into the existing application player.
pub mod local_control;

/// OS-key-backed authenticated encryption for retained native credentials.
pub mod secret_storage;
#[cfg(test)]
mod secret_storage_test_support;

#[cfg(test)]
#[global_allocator]
static AUDIO_AUDIT_ALLOCATOR: aede_audio::realtime_audit::Allocator =
    aede_audio::realtime_audit::Allocator;

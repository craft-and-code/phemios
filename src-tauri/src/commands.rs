use serde::Serialize;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct RuntimeInfo {
    bridge_version: u32,
    name: &'static str,
    version: &'static str,
    native: bool,
    os_alarms: serde_json::Value,
    embedded: serde_json::Value,
    support_available: bool,
    capabilities: Vec<&'static str>,
    #[cfg(target_os = "macos")]
    #[serde(skip_serializing_if = "Option::is_none")]
    shazam_symbol: Option<String>,
}

#[tauri::command]
pub(crate) fn runtime_info() -> Result<RuntimeInfo, String> {
    #[cfg(target_os = "macos")]
    let recognition = crate::recognition::available().then_some("macos_shazam_v1");
    #[cfg(not(target_os = "macos"))]
    let recognition = None;
    #[cfg(target_os = "macos")]
    let presentation = crate::presentation::available().then_some("macos_presentation_v1");
    #[cfg(not(target_os = "macos"))]
    let presentation = None;
    Ok(RuntimeInfo {
        bridge_version: phemios_core::BRIDGE_VERSION,
        name: "Phémios",
        version: env!("CARGO_PKG_VERSION"),
        native: true,
        os_alarms: serde_json::json!({"supported":phemios_core::os_alarms::supported(),"wakeId":phemios_core::os_alarms::wake_id(std::env::args_os()),"wakeSource":phemios_core::os_alarms::wake_source(std::env::args_os())}),
        support_available: phemios_core::support::available(),
        capabilities: [
            "local_player_control_v1",
            "local_application_control_v1",
            #[cfg(target_os = "macos")]
            "media_keys_v1",
            "interface_language_v1",
            #[cfg(target_os = "macos")]
            "macos_airplay_v1",
            #[cfg(any(target_os = "macos", target_os = "windows", target_os = "linux"))]
            "mtv_detached_window_v1",
            "native_session_read",
            "native_dvd_v1",
            "bluray_folders_v1",
            #[cfg(target_os = "macos")]
            "dvd_window_controls_v1",
            "native_cd_dsp_v1",
            "native_dvd_pcm64_v1",
            "local_account_init_v1",
            "diagnostic_export",
            "assistant_v1",
            "assistant_dj_preview_v1",
            "assistant_dj_dialogue_v1",
            "audio_chain_diagnostic_v1",
            "support_host_v1",
            "library_tools_v1",
            "disc_names_v1",
            "film_chapters_v1",
            "acoustid_contribution_v1",
            "account_backup_v1",
            "library_integrity_v1",
            "library_maintenance_v1",
            "eac_verification_v1",
            "podcast_directory",
            "radio_now_playing",
            "radio_current_track",
            "radio_store_listing",
            #[cfg(any(target_os = "macos", target_os = "linux", target_os = "windows"))]
            "tidal_oauth_test_v1",
            #[cfg(target_os = "macos")]
            "tidal_collection_v1",
            #[cfg(target_os = "macos")]
            "tidal_catalogue_v1",
            #[cfg(target_os = "macos")]
            "tidal_entitlements_v1",
            #[cfg(target_os = "macos")]
            "tidal_status_v1",
            #[cfg(target_os = "macos")]
            "tidal_status_v2",
            #[cfg(target_os = "macos")]
            "qobuz_auth_v1",
            "radio_headlines",
            "radio_headlines_search",
            "global_search_v1",
            "native_sleep_fade",
            "native_alarm_fade",
            "native_window_placement",
            "calendar_subscriptions",
            "listenbrainz_v1",
            "native_playback_resume",
            "parallel_transfer_destinations",
            "share_card_download",
            "artist_pdf_download_v1",
            "artist_pdf_images_v2",
            "physical_collection_bridge_v1",
            "cloudinary_share_upload",
            "transfer_reveal",
            "native_dsd_dop",
            "native_integer_pcm",
            "native_device_volume_v1",
            "native_flac_impulse_v1",
            "server_cache_clear",
            "image_cache_v1",
            "image_cache_artist_refresh_v1",
            "original_artwork_v1",
            "local_exclusion_picker",
            "library_folder_actions",
            "library_folder_download",
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "windows"))]
            "native_album_video_ranges_v1",
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "windows"))]
            "native_album_video_formats_v1",
            #[cfg(any(target_os = "macos", target_os = "ios", target_os = "windows"))]
            "native_album_video_meter_v1",
            #[cfg(all(
                feature = "video-gstreamer",
                any(target_os = "macos", target_os = "windows")
            ))]
            "native_album_video_gstreamer_v1",
        ]
        .into_iter()
        .chain(crate::media_audio::available().then_some("media_dsp_f64_v1"))
        .chain(crate::media_audio::buffered().then_some("media_pcm_ingress_v1"))
        .chain(recognition)
        .chain(presentation)
        .chain(presentation.map(|_| "macos_presentation_modes_v1"))
        .chain(presentation.map(|_| "macos_airplay_sender_v1"))
        .chain({
            #[cfg(target_os = "macos")]
            {
                crate::presentation::independent_available()
                    .then_some("macos_presentation_independent_v1")
            }
            #[cfg(not(target_os = "macos"))]
            {
                None
            }
        })
        .collect(),
        #[cfg(target_os = "macos")]
        shazam_symbol: crate::recognition::symbol(),
        embedded: serde_json::from_str(include_str!("../binaries/versions.json"))
            .map_err(|_| "Embedded version metadata is invalid".to_string())?,
    })
}

/// Open an explicit source URL in the system browser without exposing shell or file-opening capabilities.
#[tauri::command]
pub(crate) async fn external_open(version: u32, url: String) -> Result<(), String> {
    crate::aede::bridge(version)?;
    crate::aede::blocking(move || phemios_core::external_links::open_browser(&url)).await
}

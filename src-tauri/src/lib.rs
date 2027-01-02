//! Desktop wiring; domain rules belong to Aède, client policies to phemios-core.
#![warn(missing_docs)]
#[cfg(test)]
mod account_test_support;
mod aede;
#[cfg(target_os = "macos")]
mod airplay;
#[cfg(target_os = "macos")]
mod airplay_routes;
mod alarms;
mod album_video;
mod analysis_import;
mod articles;
mod artist_pdf;
mod assistant;
mod awake;
mod calendar;
mod cd;
mod cd_accounts;
mod cd_image;
mod cd_metadata;
mod commands;
mod concerts;
mod diagnostics;
mod display_awake;
mod dvd;
mod encyclopedia;
mod exports;
mod hqplayer;
mod hqplayer_state;
mod language;
mod library_documents;
mod library_folders;
mod listenbrainz;
mod local;
mod local_control;
mod local_lifecycle;
#[cfg(test)]
mod local_secret_test_support;
mod media_audio;
#[cfg(target_os = "macos")]
mod media_keys;
mod media_proxy;
#[cfg(target_os = "macos")]
mod menu;
mod mtv;
mod native_ipc;
mod notes;
mod personal_backup;
mod playback;
mod playback_close;
mod playback_routing;
mod podcast;
#[cfg(target_os = "macos")]
mod presentation;
#[cfg(target_os = "macos")]
mod qobuz;
mod radio;
#[cfg(target_os = "macos")]
mod recognition;
mod secret_storage;
mod server_profile;
mod sessions;
mod share_card;
mod snapshots;
#[cfg(target_os = "macos")]
mod streaming_account;
mod support;
mod themes;
mod tidal;
mod transfer;
mod transfer_folder;
mod volumes;
mod window_placement;
use tauri::Manager;

/// Start the local desktop window with its minimal capability set.
pub fn run() -> Result<(), tauri::Error> {
    let app = tauri::Builder::default()
        .manage(std::sync::Arc::new(local_control::Control::default()))
        .manage(mtv::Player::default())
        .manage(dvd::Dvd::default())
        .manage(phemios_core::playback::MediaInput::default())
        .manage(media_proxy::Proxies::default())
        .manage(album_video::VideoGrant::default())
        .register_asynchronous_uri_scheme_protocol("phemios-video", album_video::respond)
        .manage(playback_close::Close::default())
        .manage(library_documents::Documents::default())
        .manage(tidal::ConnectionTest::default())
        .on_window_event(|window, event| {
            if let tauri::WindowEvent::CloseRequested { api, .. } = event
                && window.label() == "main"
                && let Some(token) = window.state::<dvd::Dvd>().token()
            {
                api.prevent_close();
                let dvd = window.state::<dvd::Dvd>().inner().clone();
                let player = window
                    .state::<std::sync::Arc<phemios_core::playback::Player>>()
                    .inner()
                    .clone();
                let window = window.clone();
                tauri::async_runtime::spawn_blocking(move || {
                    let _ = dvd.close(&token, &player);
                    let _ = window.close();
                });
                return;
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event
                && window.label() == "main"
                && window
                    .state::<playback_close::Close>()
                    .request(window.app_handle())
            {
                api.prevent_close();
            }
        })
        .plugin(tauri_plugin_dialog::init())
        .setup(|app| {
            let config = app
                .config()
                .app
                .windows
                .iter()
                .find(|window| window.label == "main")
                .ok_or("Main window configuration is missing")?;
            let main = tauri::WebviewWindowBuilder::from_config(app, config)?
                .initialization_script_for_all_frames(media_audio::bootstrap()?);
            let main = {
                let handle = app.handle().clone();
                main.on_new_window(move |url, features| {
                    use tauri::webview::NewWindowResponse;
                    if let Some(key) = url.as_str().strip_prefix("about:blank#phemios-mtv-") {
                        let Ok(label) = mtv::window_label(key) else {
                            return NewWindowResponse::Deny;
                        };
                        if handle.get_webview_window(&label).is_some() {
                            return NewWindowResponse::Deny;
                        }
                        let permitted = url.clone();
                        let mut initial = url.clone();
                        initial.set_fragment(None);
                        let player = handle.state::<mtv::Player>().0.clone();
                        let Ok(audio) = media_audio::bootstrap() else {
                            return NewWindowResponse::Deny;
                        };
                        let result = tauri::WebviewWindowBuilder::new(
                            &handle,
                            label,
                            tauri::WebviewUrl::External(initial),
                        )
                        .window_features(features)
                        .initialization_script_for_all_frames(audio)
                        .title("Phémios · MTV")
                        .inner_size(960.0, 640.0)
                        .min_inner_size(480.0, 360.0)
                        .decorations(true)
                        .resizable(true)
                        .focused(true)
                        .on_navigation(move |url| {
                            let Ok(held) = player.lock() else {
                                return false;
                            };
                            mtv::navigation_allowed(
                                url,
                                &permitted,
                                held.as_ref().map(|page| page.url()),
                            )
                        })
                        .build();
                        return match result {
                            Ok(window) => NewWindowResponse::Create { window },
                            Err(_) => NewWindowResponse::Deny,
                        };
                    }
                    #[cfg(not(target_os = "macos"))]
                    return NewWindowResponse::Allow;
                    #[cfg(target_os = "macos")]
                    {
                        let Some(key) =
                            url.as_str().strip_prefix("about:blank#phemios-television-")
                        else {
                            return NewWindowResponse::Allow;
                        };
                        let Ok(label) = presentation::television_label(key) else {
                            return NewWindowResponse::Deny;
                        };
                        if handle.get_webview_window(&label).is_some() {
                            return NewWindowResponse::Deny;
                        }
                        let permitted = url.clone();
                        let mut initial = url.clone();
                        initial.set_fragment(None);
                        let result = tauri::WebviewWindowBuilder::new(
                            &handle,
                            label,
                            tauri::WebviewUrl::External(initial),
                        )
                        .window_features(features)
                        .title(language::text(
                            "Phémios · Lecture TV",
                            "Phémios · TV playback",
                        ))
                        .inner_size(1280.0, 720.0)
                        .decorations(false)
                        .resizable(false)
                        .skip_taskbar(true)
                        .focused(false)
                        .focusable(false)
                        .always_on_bottom(true)
                        // The TV renderer must keep drawing while the independent Mac window covers it.
                        .background_throttling(
                            tauri::utils::config::BackgroundThrottlingPolicy::Disabled,
                        )
                        .on_navigation(move |url| {
                            url.as_str() == "about:blank" || url == &permitted
                        })
                        .build();
                        match result {
                            Ok(window) => NewWindowResponse::Create { window },
                            Err(_) => NewWindowResponse::Deny,
                        }
                    }
                })
            };
            main.build()?;
            diagnostics::install(app.handle());
            #[cfg(target_os = "macos")]
            menu::install(app)?;
            #[cfg(target_os = "macos")]
            media_keys::install();
            #[cfg(target_os = "macos")]
            app.manage(presentation::Sharing::default());
            let secret_storage = std::sync::Arc::new(phemios_core::secret_storage::Codec::new(
                std::sync::Arc::new(secret_storage::NativeKeys::new(app.path().app_data_dir()?)),
            ));
            #[cfg(target_os = "macos")]
            app.manage(std::sync::Arc::new(airplay_routes::Routing::new(
                app.path().app_data_dir()?.join("private"),
                secret_storage.clone(),
            )));
            app.manage(std::sync::Arc::new(listenbrainz::ListenBrainz(
                std::sync::Mutex::new(
                    phemios_core::listenbrainz::Store::new(
                        app.path().app_data_dir()?.join("private"),
                    )
                    .with_secret_storage(secret_storage.clone()),
                ),
            )));
            app.manage(std::sync::Arc::new(calendar::Calendars(
                std::sync::Mutex::new(
                    phemios_core::calendar::Store::new(app.path().app_data_dir()?.join("private"))
                        .with_secret_storage(secret_storage.clone()),
                ),
            )));
            app.manage(std::sync::Arc::new(alarms::Alarms(std::sync::Mutex::new(
                phemios_core::os_alarms::Store::new(app.path().app_data_dir()?.join("private")),
            ))));
            let root = app.path().app_data_dir()?.join("cache");
            let cache = phemios_core::cache::Cache::new(root);
            let source = |cache| aede::SourceState {
                session: std::sync::Arc::new(std::sync::Mutex::new(None)),
                generation: std::sync::Arc::new(std::sync::atomic::AtomicU64::new(0)),
                snapshot: std::sync::Arc::new(std::sync::Mutex::new(None)),
                cache,
            };
            let executable = std::env::current_exe()?
                .parent()
                .ok_or("Application executable has no parent")?
                .join(if cfg!(windows) {
                    "phemios-aede.exe"
                } else {
                    "phemios-aede"
                });
            app.manage(aede::Aede {
                server: source(cache.clone()),
                local: source(cache.local()),
                engine: std::sync::Arc::new(std::sync::Mutex::new(
                    phemios_core::local::Engine::new(
                        app.path().app_data_dir()?.join("local-engine"),
                        executable,
                    )
                    .with_secret_storage(secret_storage.clone()),
                )),
                local_lifecycle: std::sync::Arc::new(local_lifecycle::Lifecycle::default()),
                playback_source: std::sync::Arc::new(std::sync::Mutex::new(
                    phemios_core::federation::Source::Server,
                )),
                articles: std::sync::Arc::new(std::sync::Mutex::new(
                    phemios_core::article_store::Store::new(
                        app.path().app_data_dir()?.join("private-articles"),
                    ),
                )),
                podcasts: std::sync::Arc::new(std::sync::Mutex::new(
                    phemios_core::podcast_store::Store::new(
                        app.path().app_data_dir()?.join("private-podcasts"),
                    ),
                )),
                downloads: app.path().download_dir()?,
            });
            app.manage(std::sync::Arc::new(
                phemios_core::playback::Player::default(),
            ));
            app.manage(hqplayer::HqPlayer::default());
            app.manage(std::sync::Arc::new(display_awake::Awake::new()));
            app.manage(cd::Cd::default());
            app.manage(std::sync::Arc::new(transfer::Transfers::default()));
            app.manage(artist_pdf::ArtistPhotos::default());
            app.manage(encyclopedia::Encyclopedia::new(
                app.path().app_data_dir()?.join("public-biographies"),
            ));
            #[cfg(target_os = "macos")]
            app.manage(tidal::library::Credentials::default());
            #[cfg(target_os = "macos")]
            app.manage(qobuz::Connections::default());
            app.manage(concerts::Concerts::default());
            app.manage(radio::Radio::default());
            app.manage(podcast::Podcasts {
                feeds: std::sync::Arc::new(std::sync::Mutex::new(
                    phemios_core::podcast::FeedClient::default(),
                )),
                download: std::sync::Arc::new(std::sync::Mutex::new(())),
            });
            Ok(())
        })
        .invoke_handler(native_ipc::main_only(tauri::generate_handler![
            #[cfg(target_os = "macos")]
            media_keys::media_keys_listen,
            #[cfg(target_os = "macos")]
            media_keys::media_keys_update,
            language::interface_language,
            #[cfg(target_os = "macos")]
            recognition::recognition_start,
            #[cfg(target_os = "macos")]
            recognition::recognition_cancel,
            commands::runtime_info,
            dvd::dvd,
            dvd::dvd_controls,
            #[cfg(target_os = "macos")]
            qobuz::qobuz_status,
            #[cfg(target_os = "macos")]
            qobuz::qobuz_connect_start,
            #[cfg(target_os = "macos")]
            qobuz::qobuz_connect_cancel,
            #[cfg(target_os = "macos")]
            qobuz::qobuz_disconnect,
            tidal::tidal_test_start,
            tidal::tidal_test_cancel,
            #[cfg(target_os = "macos")]
            tidal::library::tidal_connect_start,
            #[cfg(target_os = "macos")]
            tidal::library::tidal_albums,
            #[cfg(target_os = "macos")]
            tidal::library::tidal_catalogue,
            #[cfg(target_os = "macos")]
            tidal::library::tidal_entitlements,
            #[cfg(target_os = "macos")]
            tidal::library::tidal_disconnect,
            #[cfg(target_os = "macos")]
            tidal::library::tidal_status,
            #[cfg(target_os = "macos")]
            tidal::library::tidal_connection_status,
            alarms::alarm_job,
            listenbrainz::listenbrainz,
            media_audio::media_audio,
            media_proxy::media_proxy_open,
            media_proxy::media_proxy_close,
            calendar::calendar_sources,
            calendar::calendar_feed,
            window_placement::window_placement_read,
            window_placement::window_placement_apply,
            analysis_import::analysis_import,
            awake::awake_open,
            awake::awake_update,
            cd::cd_scan,
            cd_metadata::cd_identify,
            cd_image::cd_open_image,
            cd::cd_start,
            cd::cd_eject,
            server_profile::aede_import_profile,
            concerts::concerts_config,
            assistant::assistant_config,
            assistant::assistant_test,
            assistant::assistant_suggest,
            assistant::assistant_dj_preview,
            concerts::ticketmaster_config,
            concerts::concerts_events,
            #[cfg(target_os = "macos")]
            airplay::airplay_settings,
            #[cfg(target_os = "macos")]
            airplay_routes::airplay_receiver,
            #[cfg(target_os = "macos")]
            presentation::presentation_devices,
            #[cfg(target_os = "macos")]
            presentation::presentation_view_close,
            #[cfg(target_os = "macos")]
            presentation::presentation_inspect,
            #[cfg(target_os = "macos")]
            presentation::presentation_start,
            #[cfg(target_os = "macos")]
            presentation::presentation_connect,
            #[cfg(target_os = "macos")]
            presentation::presentation_status,
            #[cfg(target_os = "macos")]
            presentation::presentation_stop,
            commands::external_open,
            encyclopedia::encyclopedia_search,
            encyclopedia::encyclopedia_article,
            encyclopedia::encyclopedia_title,
            encyclopedia::biography_cached,
            encyclopedia::encyclopedia_translate,
            encyclopedia::encyclopedia_export,
            hqplayer::hqplayer_connect,
            hqplayer::hqplayer_disconnect,
            notes::note_export,
            artist_pdf::artist_pdf_download,
            artist_pdf::artist_pdf_photos,
            library_documents::library_document_export,
            library_documents::library_document_preview,
            library_documents::library_document_apply,
            library_documents::library_document_cancel,
            personal_backup::personal_backup_read,
            personal_backup::personal_backup_restore,
            exports::statistics_export,
            diagnostics::diagnostic_status,
            diagnostics::diagnostic_tail,
            support::support_host,
            support::support_send,
            support::support_save,
            diagnostics::diagnostic_event,
            diagnostics::diagnostic_export,
            diagnostics::diagnostic_clear,
            exports::preferences_import,
            exports::preferences_export,
            themes::theme_import,
            themes::theme_export,
            transfer_folder::transfer_pick_folder,
            transfer_folder::transfer_reveal,
            share_card::share_card_download,
            transfer_folder::transfer_forget_folder,
            volumes::players_discover,
            volumes::players_eject,
            transfer::transfer_prepare,
            transfer::transfer_start,
            transfer::transfer_status,
            transfer::transfer_cancel,
            local::local_status,
            local::local_start,
            local::local_login,
            local::local_initialize_account,
            local::local_stop,
            local::local_pick_roots,
            local::local_pick_exclusions,
            local::local_scan,
            local::local_root_action,
            local::local_keys,
            local::local_discogs,
            podcast::podcast_directory,
            podcast::podcast_feed,
            podcast::podcast_resolve,
            podcast::podcast_download,
            mtv::mtv_player_open,
            mtv::mtv_player_close,
            mtv::mtv_window_close,
            mtv::mtv_window_focus,
            podcast::podcast_state,
            podcast::podcast_update,
            articles::article_state,
            articles::article_update,
            radio::radio_search,
            radio::radio_image,
            radio::radio_statistics,
            radio::radio_resolve,
            radio::radio_now_playing,
            radio::radio_current_track,
            radio::radio_store_listing,
            radio::radio_headlines,
            playback::playback_devices,
            playback::playback_device_volume,
            playback::playback_state,
            playback::audio_chain_benchmark,
            local_control::local_control_listen,
            local_control::local_control_unlisten,
            local_control::local_control_reply,
            playback_close::playback_close_listen,
            playback_close::playback_close_unlisten,
            playback_close::playback_finish_close,
            playback::playback_start,
            playback::playback_append,
            playback::playback_control,
            playback::playback_profile,
            playback::playback_presets,
            playback::playback_impulse,
            aede::aede_session,
            aede::aede_login,
            aede::aede_logout,
            aede::aede_sync,
            aede::aede_cache,
            aede::aede_clear_server_cache,
            aede::aede_image_cache,
            aede::aede_request,
            aede::aede_artwork,
            aede::aede_missing_cover,
            aede::aede_download,
            aede::aede_open_booklet,
            album_video::album_video_open,
            album_video::album_video_close,
            album_video::album_video_prepare,
            library_folders::library_folder_action,
            library_folders::library_folder_download,
            aede::aede_download_analysis,
            aede::aede_download_spectrum
        ]))
        .build(tauri::generate_context!())?;
    app.run(|handle, event| {
        if matches!(event, tauri::RunEvent::Exit) {
            diagnostics::shutdown(handle);
        }
        if let tauri::RunEvent::ExitRequested { ref api, .. } = event
            && let Some(token) = handle.state::<dvd::Dvd>().token()
        {
            api.prevent_exit();
            let dvd = handle.state::<dvd::Dvd>().inner().clone();
            let player = handle
                .state::<std::sync::Arc<phemios_core::playback::Player>>()
                .inner()
                .clone();
            let app = handle.clone();
            tauri::async_runtime::spawn_blocking(move || {
                let _ = dvd.close(&token, &player);
                app.exit(0);
            });
            return;
        }
        if let tauri::RunEvent::ExitRequested { ref api, .. } = event
            && handle.state::<playback_close::Close>().request(handle)
        {
            api.prevent_exit();
        }
    });
    Ok(())
}

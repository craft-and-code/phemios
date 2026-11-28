use tauri::{
    WebviewWindowBuilder,
    ipc::{CallbackFn, InvokeBody},
    test::{get_ipc_response, mock_builder, mock_context, noop_assets},
    webview::InvokeRequest,
};
#[tauri::command]
fn harmless_probe() -> &'static str {
    "primary command reached"
}
#[test]
fn local_secondary_webviews_cannot_reach_application_commands() {
    let app = mock_builder()
        .invoke_handler(super::main_only(tauri::generate_handler![harmless_probe]))
        .build(mock_context(noop_assets()))
        .unwrap();
    for label in ["main", "mtv-test", "television-test"] {
        let window = WebviewWindowBuilder::new(&app, label, Default::default())
            .build()
            .unwrap();
        let response = get_ipc_response(
            &window,
            InvokeRequest {
                cmd: "harmless_probe".into(),
                callback: CallbackFn(0),
                error: CallbackFn(1),
                url: if cfg!(windows) {
                    "http://tauri.localhost/"
                } else {
                    "tauri://localhost/"
                }
                .parse()
                .unwrap(),
                body: InvokeBody::default(),
                headers: Default::default(),
                invoke_key: tauri::test::INVOKE_KEY.into(),
            },
        );
        if label == "main" {
            assert_eq!(
                response.unwrap().deserialize::<String>().unwrap(),
                "primary command reached"
            );
        } else {
            assert!(
                response.is_err(),
                "{label} unexpectedly reached an application command"
            );
        }
    }
}

#[test]
fn remote_content_in_the_primary_window_has_no_application_command_access() {
    let app = mock_builder()
        .invoke_handler(super::main_only(tauri::generate_handler![harmless_probe]))
        .build(mock_context(noop_assets()))
        .unwrap();
    let window = WebviewWindowBuilder::new(&app, "main", Default::default())
        .build()
        .unwrap();
    let response = get_ipc_response(
        &window,
        InvokeRequest {
            cmd: "harmless_probe".into(),
            callback: CallbackFn(0),
            error: CallbackFn(1),
            url: "https://example.invalid/".parse().unwrap(),
            body: InvokeBody::default(),
            headers: Default::default(),
            invoke_key: tauri::test::INVOKE_KEY.into(),
        },
    );
    assert!(
        response.is_err(),
        "remote content unexpectedly reached an application command"
    );
}

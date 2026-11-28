//! Keep application commands inside the primary trusted webview.
use tauri::{Runtime, ipc::Invoke};
pub(crate) fn main_only<R: Runtime>(
    handler: impl Fn(Invoke<R>) -> bool + Send + Sync + 'static,
) -> impl Fn(Invoke<R>) -> bool + Send + Sync + 'static {
    move |invoke| {
        if invoke.message.webview_ref().label() != "main" {
            invoke
                .resolver
                .reject("Opération native non prise en charge.");
            return true;
        }
        handler(invoke)
    }
}
#[cfg(test)]
#[path = "native_ipc_tests.rs"]
mod tests;

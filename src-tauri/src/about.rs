//! The menu item "About PhotoWrench". The frontend shows the dialog (`src/lib/About.svelte`).

use tauri::{AppHandle, Emitter, Manager, Runtime};

/// Id of the menu item and name of the event for the frontend.
pub const ID: &str = "about";

/// Brings the main window to the front and shows the dialog there.
pub fn open<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
    let _ = app.emit(ID, ());
}

//! The "About PhotoWrench" window. Its content is the route `/about` of the frontend.

use tauri::{AppHandle, Manager, Runtime, WebviewUrl, WebviewWindowBuilder};

/// Label of the window and id of the menu item.
pub const ID: &str = "about";

/// Shows the window, or brings it to the front.
pub fn open<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(ID) {
        let _ = window.unminimize();
        let _ = window.set_focus();
        return;
    }
    let app = app.clone();
    // Creating a window inside an event handler blocks forever on Windows.
    std::thread::spawn(move || {
        if let Err(e) = build(&app) {
            eprintln!("About window: {e}");
        }
    });
}

fn build<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<()> {
    let window = WebviewWindowBuilder::new(app, ID, WebviewUrl::App("about".into()))
        .title(crate::i18n::about_title(app))
        .inner_size(520.0, 600.0)
        .min_inner_size(420.0, 480.0)
        .center();
    // Elsewhere, every window would show the menu bar of the app.
    #[cfg(not(target_os = "macos"))]
    let window = window.menu(tauri::menu::Menu::new(app)?);
    window.build()?;
    Ok(())
}

/// Closes the window together with the main one, so the app quits.
pub fn close<R: Runtime>(app: &AppHandle<R>) {
    if let Some(window) = app.get_webview_window(ID) {
        let _ = window.close();
    }
}

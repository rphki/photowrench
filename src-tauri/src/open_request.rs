//! Images the system asks the app to open ("Open with" in Finder, Explorer or a Linux file
//! manager). The path waits here until the frontend is ready to take it.

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use tauri::{AppHandle, Emitter, Manager, Runtime, Url};

pub struct OpenRequest(pub Mutex<Option<PathBuf>>);

/// First file on a command line (`args` includes the program), relative to `cwd`.
pub fn from_args(args: impl IntoIterator<Item = String>, cwd: &Path) -> Option<PathBuf> {
    let arg = args.into_iter().skip(1).find(|a| !a.starts_with('-'))?;
    // Only file URLs: "C:\photo.jpg" would also parse as a URL.
    if arg.starts_with("file://") {
        return Url::parse(&arg).ok()?.to_file_path().ok();
    }
    Some(cwd.join(arg))
}

/// Stores a request of the running app, tells the frontend and brings the window to the front.
pub fn submit<R: Runtime>(app: &AppHandle<R>, path: Option<PathBuf>) {
    if let Some(path) = path {
        if let Ok(mut request) = app.state::<OpenRequest>().0.lock() {
            *request = Some(path);
        }
        let _ = app.emit("open-request", ());
    }
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn parse(args: &[&str]) -> Option<PathBuf> {
        let cwd = std::env::temp_dir();
        from_args(args.iter().map(|a| a.to_string()), &cwd)
    }

    #[test]
    fn finds_the_file_on_the_command_line() {
        let cwd = std::env::temp_dir();
        assert_eq!(parse(&["photowrench"]), None);
        assert_eq!(parse(&["photowrench", "--flag"]), None);
        assert_eq!(
            parse(&["photowrench", "--flag", "a b.jpg", "c.jpg"]),
            Some(cwd.join("a b.jpg"))
        );
        let absolute = cwd.join("ä 1.jpg");
        assert_eq!(
            parse(&["photowrench", absolute.to_str().unwrap()]),
            Some(absolute.clone())
        );
        let url = Url::from_file_path(&absolute).unwrap();
        assert_eq!(parse(&["photowrench", url.as_str()]), Some(absolute));
    }
}

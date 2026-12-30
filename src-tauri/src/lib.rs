mod about;
mod files;
mod i18n;
mod imaging;
mod library;
mod open_request;
mod relocate;
mod save;
mod transfer;

use std::path::{Path, PathBuf};
use std::sync::Mutex;

use i18n::{Msg, tr, tr_with};
use library::{ImageEntry, OpenFolder};
use open_request::OpenRequest;
use photowrench_core::center_bloat::{self, Face};
use photowrench_core::correction::{self, Mapping, Settings};
use photowrench_core::metadata::ImageInfo;
use photowrench_core::perspective::{self, GuideLine, PerspectiveSettings};
use relocate::LastChange;
use tauri::{Emitter, Manager, State};

#[derive(serde::Serialize)]
struct Opened {
    #[serde(flatten)]
    listing: library::Listing,
    /// The image whose folder was opened, if the path was one.
    selected: Option<PathBuf>,
}

/// Opens a folder, or the folder of an image: remembers it as the allowed source and lists its
/// images.
#[tauri::command]
async fn open_folder(path: String, folder: State<'_, OpenFolder>) -> Result<Opened, String> {
    let path = PathBuf::from(&path)
        .canonicalize()
        .map_err(|e| tr_with(Msg::FolderNotFound, e))?;
    let selected = (path.is_file() && library::is_image(&path)).then(|| path.clone());
    let dir = match selected.as_ref().and_then(|image| image.parent()) {
        Some(parent) => parent.to_path_buf(),
        None => path,
    };
    if !dir.is_dir() {
        return Err(tr(Msg::NotAFolder).into());
    }
    let listing = tauri::async_runtime::spawn_blocking({
        let dir = dir.clone();
        move || library::scan_folder(&dir)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| tr_with(Msg::FolderUnreadable, e))?;
    *folder.0.lock().map_err(|e| e.to_string())? = Some(dir);
    Ok(Opened { listing, selected })
}

/// Image or folder the system asked the app to open, once.
#[tauri::command]
fn take_open_request(request: State<'_, OpenRequest>) -> Option<PathBuf> {
    request.0.lock().ok()?.take()
}

/// EXIF dates taken for sorting, in the order of `paths`.
#[tauri::command]
async fn dates_taken(
    paths: Vec<PathBuf>,
    app: tauri::AppHandle,
) -> Result<Vec<Option<String>>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !paths.iter().all(|path| imaging::is_allowed(&app, path)) {
            return Err(tr(Msg::ImageNotInFolder).to_string());
        }
        Ok(library::dates_taken(&paths))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Renames an image; `stem` is the new name without the extension.
#[tauri::command]
async fn rename_image(
    path: PathBuf,
    stem: String,
    app: tauri::AppHandle,
) -> Result<SaveResult, String> {
    change_image(app, path, move |path| files::rename(path, &stem)).await
}

/// Runs a file action on an image of the opened folder and lists the folder again.
async fn change_image(
    app: tauri::AppHandle,
    path: PathBuf,
    action: impl FnOnce(&Path) -> Result<PathBuf, String> + Send + 'static,
) -> Result<SaveResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !imaging::is_allowed(&app, &path) {
            return Err(tr(Msg::ImageNotInFolder).to_string());
        }
        let dir = path.parent().ok_or(tr(Msg::NoFolderOpen))?.to_path_buf();
        let path = action(&path)?;
        let images = library::scan_folder(&dir)
            .map_err(|e| tr_with(Msg::FolderUnreadable, e))?
            .images;
        Ok(SaveResult {
            path: path.to_string_lossy().to_string(),
            images,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Result of a change to several images.
#[derive(serde::Serialize, Default)]
struct ChangeResult {
    /// The opened folder afterwards.
    listing: Option<library::Listing>,
    /// Names, before the change, of the images it was done for.
    done: Vec<String>,
    /// Nothing was changed, as this many names are taken in the target.
    conflicts: usize,
    /// Why it stopped early.
    error: Option<String>,
}

/// Moves images to the system trash, one after the other until the first error.
#[tauri::command]
async fn trash_images(paths: Vec<PathBuf>, app: tauri::AppHandle) -> Result<ChangeResult, String> {
    change_images(app, paths, |_, _, paths| {
        let mut result = ChangeResult::default();
        for path in paths {
            match files::trash(path) {
                Ok(()) => result.done.push(relocate::file_name(path)),
                Err(e) => {
                    result.error = Some(e);
                    break;
                }
            }
        }
        Ok(result)
    })
    .await
}

/// Moves or copies images into the subfolder `folder` of the opened one.
#[tauri::command]
async fn transfer_images(
    paths: Vec<PathBuf>,
    folder: String,
    mode: transfer::Mode,
    on_conflict: transfer::OnConflict,
    app: tauri::AppHandle,
) -> Result<ChangeResult, String> {
    change_images(app, paths, move |app, dir, paths| {
        let mut result = ChangeResult::default();
        match transfer::transfer(dir, paths, &folder, mode, on_conflict)? {
            transfer::Outcome::Conflicts(count) => result.conflicts = count,
            transfer::Outcome::Done(done, undo) => {
                if undo.is_some() {
                    remember(app, undo)?;
                }
                result.done = done;
            }
        }
        Ok(result)
    })
    .await
}

/// Renames images; `stems` are the new names without the extension, in the order of `paths`.
#[tauri::command]
async fn rename_images(
    paths: Vec<PathBuf>,
    stems: Vec<String>,
    app: tauri::AppHandle,
) -> Result<ChangeResult, String> {
    change_images(app, paths, move |app, _, paths| {
        let files: Vec<_> = paths.iter().cloned().zip(stems).collect();
        remember(app, Some(files::rename_all(&files)?))?;
        Ok(ChangeResult {
            done: paths.iter().map(|p| relocate::file_name(p)).collect(),
            ..Default::default()
        })
    })
    .await
}

/// Undoes the last move or renaming of several images, also when another folder is open.
#[tauri::command]
async fn undo_change(app: tauri::AppHandle) -> Result<ChangeResult, String> {
    change_images(app, Vec::new(), |app, _, _| {
        let state = app.state::<LastChange>();
        let mut last = state.0.lock().map_err(|e| e.to_string())?;
        if let Some(undo) = last.as_ref() {
            undo.run()?;
            *last = None;
        }
        Ok(ChangeResult::default())
    })
    .await
}

fn remember(app: &tauri::AppHandle, undo: Option<relocate::Undo>) -> Result<(), String> {
    *app.state::<LastChange>()
        .0
        .lock()
        .map_err(|e| e.to_string())? = undo;
    Ok(())
}

/// Runs a change on images of the opened folder and lists the folder again.
async fn change_images(
    app: tauri::AppHandle,
    paths: Vec<PathBuf>,
    action: impl FnOnce(&tauri::AppHandle, &Path, &[PathBuf]) -> Result<ChangeResult, String>
    + Send
    + 'static,
) -> Result<ChangeResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if !paths.iter().all(|path| imaging::is_allowed(&app, path)) {
            return Err(tr(Msg::ImageNotInFolder).to_string());
        }
        let dir = app
            .state::<OpenFolder>()
            .0
            .lock()
            .map_err(|e| e.to_string())?
            .clone()
            .ok_or(tr(Msg::NoFolderOpen))?;
        let mut result = action(&app, &dir, &paths)?;
        let listing = library::scan_folder(&dir).map_err(|e| tr_with(Msg::FolderUnreadable, e))?;
        result.listing = Some(listing);
        Ok(result)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Starting points of the folder tree. `kind` names the user's folders for translation.
#[derive(serde::Serialize)]
struct TreeRoot {
    #[serde(flatten)]
    directory: library::Directory,
    kind: Option<&'static str>,
}

#[tauri::command]
async fn tree_roots(app: tauri::AppHandle) -> Vec<TreeRoot> {
    let paths = app.path();
    let mut roots: Vec<TreeRoot> = Vec::new();
    let mut add = |path: &Path, name: Option<String>, kind| {
        // Canonical like the opened folder, so that the paths can be compared.
        let Ok(path) = path.canonicalize() else {
            return;
        };
        let text = path.to_string_lossy();
        if path.is_dir() && !roots.iter().any(|root| root.directory.path() == text) {
            let name = name.unwrap_or_else(|| relocate::file_name(&path));
            roots.push(TreeRoot {
                directory: library::Directory::new(&path, name),
                kind,
            });
        }
    };
    for (path, kind) in [
        (paths.picture_dir(), Some("pictures")),
        (paths.desktop_dir(), Some("desktop")),
        (paths.download_dir(), Some("downloads")),
        (paths.home_dir(), None),
    ] {
        if let Ok(path) = path {
            add(&path, None, kind);
        }
    }
    for (path, name) in library::drives() {
        add(&path, Some(name), None);
    }
    roots
}

/// Paths of the connected drives. Cheaper than `tree_roots`, to notice changes.
#[tauri::command]
async fn drives() -> Result<Vec<PathBuf>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        library::drives()
            .into_iter()
            .map(|(path, _)| path)
            .collect()
    })
    .await
    .map_err(|e| e.to_string())
}

/// Subfolders of a folder in the tree.
#[tauri::command]
async fn subfolders(path: PathBuf) -> Result<Vec<library::Directory>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        library::subfolders(&path).map_err(|e| tr_with(Msg::FolderUnreadable, e))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Image size and EXIF data for the preview.
#[tauri::command]
async fn image_info(path: String, app: tauri::AppHandle) -> Result<ImageInfo, String> {
    let path = PathBuf::from(path);
    if !imaging::is_allowed(&app, &path) {
        return Err(tr(Msg::ImageNotInFolder).into());
    }
    tauri::async_runtime::spawn_blocking(move || library::read_info(&path))
        .await
        .map_err(|e| e.to_string())
}

/// Correction constants for the GPU preview shader.
#[tauri::command]
fn correction_mapping(settings: Settings, width: u32, height: u32) -> Mapping {
    Mapping::new(&settings, width, height)
}

/// Perspective settings that make the guide lines vertical/horizontal.
#[tauri::command]
fn solve_perspective(
    lines: Vec<GuideLine>,
    width: u32,
    height: u32,
    settings: Settings,
) -> PerspectiveSettings {
    perspective::solve(
        &lines,
        width,
        height,
        settings.focal(),
        settings.perspective,
    )
}

/// Edge length of the image face detection runs on (faces in selfies are large).
const FACE_DETECTION_SIZE: u32 = 1200;

/// Finds faces for Center Bloat Correction (ellipses in normalised coordinates).
#[tauri::command]
async fn detect_faces(path: String, app: tauri::AppHandle) -> Result<Vec<Face>, String> {
    let path = PathBuf::from(path);
    if !imaging::is_allowed(&app, &path) {
        return Err(tr(Msg::ImageNotInFolder).into());
    }
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<Face>, String> {
        let img = imaging::load_oriented(&path).map_err(|e| e.to_string())?;
        let gray = img
            .resize(
                FACE_DETECTION_SIZE,
                FACE_DETECTION_SIZE,
                image::imageops::FilterType::Triangle,
            )
            .to_luma8();
        Ok(center_bloat::detect_faces(
            gray.as_raw(),
            gray.width(),
            gray.height(),
        ))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Computes the correction on the CPU and returns the result as JPEG.
/// `size` limits the edge length (0 = full resolution). Used as the preview when WebGL2
/// is missing.
#[tauri::command]
async fn render_corrected(
    path: String,
    settings: Settings,
    size: u32,
    app: tauri::AppHandle,
) -> Result<tauri::ipc::Response, String> {
    let path = PathBuf::from(path);
    if !imaging::is_allowed(&app, &path) {
        return Err(tr(Msg::ImageNotInFolder).into());
    }
    let jpeg = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let img = imaging::load_oriented(&path).map_err(|e| e.to_string())?;
        let img = if size > 0 && (img.width() > size || img.height() > size) {
            img.resize(size, size, image::imageops::FilterType::Triangle)
        } else {
            img
        };
        let corrected = correction::apply(&img, &settings);
        photowrench_core::codec::encode_jpeg(&corrected, 92).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(jpeg))
}

/// Target of the copy, for the save dialog.
#[tauri::command]
fn save_target(path: String, app: tauri::AppHandle) -> Result<save::SaveTarget, String> {
    let path = PathBuf::from(path);
    if !imaging::is_allowed(&app, &path) {
        return Err(tr(Msg::ImageNotInFolder).into());
    }
    Ok(save::target(&path))
}

#[derive(serde::Serialize)]
#[serde(rename_all = "camelCase")]
struct SaveResult {
    /// Path of the written file.
    path: String,
    /// Re-scanned folder, so the copy and changed thumbnails show up.
    images: Vec<ImageEntry>,
}

/// Computes the correction at full resolution and saves it as a copy or over the original.
#[tauri::command]
async fn save_corrected(
    path: String,
    settings: Settings,
    mode: save::SaveMode,
    app: tauri::AppHandle,
    folder: State<'_, OpenFolder>,
) -> Result<SaveResult, String> {
    let path = PathBuf::from(path);
    if !imaging::is_allowed(&app, &path) {
        return Err(tr(Msg::ImageNotInFolder).into());
    }
    let dir = folder
        .0
        .lock()
        .map_err(|e| e.to_string())?
        .clone()
        .ok_or(tr(Msg::NoFolderOpen))?;
    tauri::async_runtime::spawn_blocking(move || -> Result<SaveResult, String> {
        let dest = save::save(&path, &settings, mode).map_err(|e| tr_with(Msg::SaveFailed, e))?;
        let images = library::scan_folder(&dir)
            .map_err(|e| e.to_string())?
            .images;
        Ok(SaveResult {
            path: dest.to_string_lossy().to_string(),
            images,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

/// UI language detected from the system ("en", "de", "es", "it" or "fr").
#[tauri::command]
fn ui_language() -> &'static str {
    i18n::lang().code()
}

#[tauri::command]
fn enable_zoom_menu(
    app: tauri::AppHandle,
    window: tauri::Window,
    enabled: bool,
) -> tauri::Result<()> {
    // Keep the photo edge-to-edge. The same actions are available by right click
    // on platforms with an in-window menu bar. On macOS these calls are no-ops.
    if enabled {
        window.hide_menu()?;
    } else {
        window.show_menu()?;
    }
    if let Some(tauri::menu::MenuItemKind::Submenu(menu)) =
        app.menu().and_then(|m| m.get("viewer-zoom"))
    {
        menu.set_enabled(enabled)?;
    }
    Ok(())
}

#[tauri::command]
fn popup_zoom_menu(window: tauri::Window, app: tauri::AppHandle) -> tauri::Result<()> {
    window.popup_menu(&i18n::zoom_menu(&app, true)?)
}

#[tauri::command]
fn popup_image_menu(
    marked: bool,
    window: tauri::Window,
    app: tauri::AppHandle,
) -> tauri::Result<()> {
    window.popup_menu(&i18n::image_menu(&app, marked)?)
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cwd = std::env::current_dir().unwrap_or_default();
    let request = open_request::from_args(
        std::env::args_os().map(|arg| arg.to_string_lossy().into_owned()),
        &cwd,
    );
    let builder = tauri::Builder::default();
    // macOS keeps one instance by itself. Must be the first plugin.
    #[cfg(any(target_os = "linux", windows))]
    let builder = builder.plugin(tauri_plugin_single_instance::init(|app, args, cwd| {
        open_request::submit(app, open_request::from_args(args, Path::new(&cwd)));
    }));
    builder
        .menu(i18n::menu)
        .on_menu_event(|app, event| {
            if event.id().as_ref() == about::ID {
                about::open(app);
            } else if let Some(action) = event.id().as_ref().strip_prefix("zoom-") {
                let _ = app.emit("viewer-zoom", action);
            } else if let Some(action) = event.id().as_ref().strip_prefix("image-") {
                let _ = app.emit("image-action", action);
            }
        })
        .plugin(tauri_plugin_dialog::init())
        // Opens links in the browser, limited to those of the About dialog (capabilities/default.json).
        .plugin(tauri_plugin_opener::init())
        .manage(OpenFolder::default())
        .manage(LastChange::default())
        .manage(OpenRequest(Mutex::new(request)))
        .register_asynchronous_uri_scheme_protocol("pwimg", |ctx, request, responder| {
            imaging::handle(ctx.app_handle().clone(), request, responder)
        })
        .invoke_handler(tauri::generate_handler![
            enable_zoom_menu,
            popup_zoom_menu,
            open_folder,
            take_open_request,
            dates_taken,
            rename_image,
            rename_images,
            trash_images,
            transfer_images,
            undo_change,
            tree_roots,
            drives,
            subfolders,
            popup_image_menu,
            image_info,
            correction_mapping,
            solve_perspective,
            detect_faces,
            render_corrected,
            save_target,
            save_corrected,
            ui_language
        ])
        .build(tauri::generate_context!())
        .expect("error while running tauri application")
        .run(|_app, _event| {
            #[cfg(target_os = "macos")]
            if let tauri::RunEvent::Opened { urls } = _event {
                let path = urls.iter().find_map(|url| url.to_file_path().ok());
                open_request::submit(_app, path);
            }
        });
}

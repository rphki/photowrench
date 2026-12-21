mod i18n;
mod imaging;
mod library;
mod save;

use std::path::PathBuf;

use i18n::{Msg, tr, tr_with};
use library::{ImageEntry, OpenFolder};
use photowrench_core::center_bloat::{self, Face};
use photowrench_core::correction::{self, Mapping, Settings};
use photowrench_core::metadata::ImageInfo;
use photowrench_core::perspective::{self, GuideLine, PerspectiveSettings};
use tauri::{Emitter, State};

/// Opens a folder: remembers it as the allowed source and lists its images.
#[tauri::command]
async fn open_folder(
    path: String,
    folder: State<'_, OpenFolder>,
) -> Result<library::Listing, String> {
    let dir = PathBuf::from(&path)
        .canonicalize()
        .map_err(|e| tr_with(Msg::FolderNotFound, e))?;
    if !dir.is_dir() {
        return Err(tr(Msg::NotAFolder).into());
    }
    let entries = tauri::async_runtime::spawn_blocking({
        let dir = dir.clone();
        move || library::scan_folder(&dir)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| tr_with(Msg::FolderUnreadable, e))?;
    *folder.0.lock().map_err(|e| e.to_string())? = Some(dir);
    Ok(entries)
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

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .menu(i18n::menu)
        .on_menu_event(|app, event| {
            if let Some(action) = event.id().as_ref().strip_prefix("zoom-") {
                let _ = app.emit("viewer-zoom", action);
            }
        })
        .plugin(tauri_plugin_dialog::init())
        .manage(OpenFolder::default())
        .register_asynchronous_uri_scheme_protocol("pwimg", |ctx, request, responder| {
            imaging::handle(ctx.app_handle().clone(), request, responder)
        })
        .invoke_handler(tauri::generate_handler![
            enable_zoom_menu,
            popup_zoom_menu,
            open_folder,
            image_info,
            correction_mapping,
            solve_perspective,
            detect_faces,
            render_corrected,
            save_target,
            save_corrected,
            ui_language
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

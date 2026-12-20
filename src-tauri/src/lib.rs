mod imaging;
mod library;
mod volume;

use std::path::PathBuf;

use library::{ImageEntry, ImageInfo, OpenFolder};
use tauri::State;
use volume::{Mapping, VolumeSettings};

/// Öffnet einen Ordner: merkt ihn sich als erlaubte Quelle und listet seine Bilder.
#[tauri::command]
async fn open_folder(
    path: String,
    folder: State<'_, OpenFolder>,
) -> Result<Vec<ImageEntry>, String> {
    let dir = PathBuf::from(&path)
        .canonicalize()
        .map_err(|e| format!("Ordner nicht gefunden: {e}"))?;
    if !dir.is_dir() {
        return Err("Das ist kein Ordner.".into());
    }
    let entries = tauri::async_runtime::spawn_blocking({
        let dir = dir.clone();
        move || library::scan_folder(&dir)
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| format!("Ordner konnte nicht gelesen werden: {e}"))?;
    *folder.0.lock().map_err(|e| e.to_string())? = Some(dir);
    Ok(entries)
}

/// Bildgröße und EXIF-Daten für die Vorschau.
#[tauri::command]
async fn image_info(path: String, app: tauri::AppHandle) -> Result<ImageInfo, String> {
    let path = PathBuf::from(path);
    if !imaging::is_allowed(&app, &path) {
        return Err("Bild liegt nicht im geöffneten Ordner.".into());
    }
    tauri::async_runtime::spawn_blocking(move || library::read_info(&path))
        .await
        .map_err(|e| e.to_string())
}

/// Konstanten der Volume-Deformation für den Shader der GPU-Vorschau.
#[tauri::command]
fn volume_mapping(settings: VolumeSettings, width: u32, height: u32) -> Mapping {
    Mapping::new(&settings, width, height)
}

/// Rechnet die Korrektur auf der CPU und liefert das Ergebnis als JPEG.
/// `size` begrenzt die Kantenlänge (0 = volle Auflösung). Dient als Vorschau, wenn WebGL2
/// fehlt, und als Grundlage für das Speichern.
#[tauri::command]
async fn render_corrected(
    path: String,
    settings: VolumeSettings,
    size: u32,
    app: tauri::AppHandle,
) -> Result<tauri::ipc::Response, String> {
    let path = PathBuf::from(path);
    if !imaging::is_allowed(&app, &path) {
        return Err("Bild liegt nicht im geöffneten Ordner.".into());
    }
    let jpeg = tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>, String> {
        let img = imaging::load_oriented(&path).map_err(|e| e.to_string())?;
        let img = if size > 0 && (img.width() > size || img.height() > size) {
            img.resize(size, size, image::imageops::FilterType::Triangle)
        } else {
            img
        };
        let corrected = volume::apply(&img, &settings);
        imaging::encode_jpeg(&corrected, 92).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())??;
    Ok(tauri::ipc::Response::new(jpeg))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .manage(OpenFolder::default())
        .register_asynchronous_uri_scheme_protocol("pwimg", |ctx, request, responder| {
            imaging::handle(ctx.app_handle().clone(), request, responder)
        })
        .invoke_handler(tauri::generate_handler![
            open_folder,
            image_info,
            volume_mapping,
            render_corrected
        ])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}

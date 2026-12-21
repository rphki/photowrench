//! Prepares images for display: decode, rotate per EXIF, downscale,
//! store as JPEG in the cache and serve them through the `pwimg://` protocol.

use std::collections::hash_map::DefaultHasher;
use std::fs::File;
use std::hash::{Hash, Hasher};
use std::io::{BufReader, Cursor};
use std::path::{Path, PathBuf};
use std::sync::OnceLock;

use image::DynamicImage;
pub use photowrench_core::BoxError;
use photowrench_core::codec::{self, Decoded};
use tauri::http::{Request, Response, StatusCode, header};
use tauri::{AppHandle, Manager, Runtime};
use tokio::sync::Semaphore;

use crate::library::{OpenFolder, is_image};

/// Edge length of the cached thumbnails. Enough for the largest slider value on Retina.
pub const THUMB_SIZE: u32 = 512;

/// Limits how many images are decoded at the same time (memory and CPU).
fn decode_permits() -> &'static Semaphore {
    static PERMITS: OnceLock<Semaphore> = OnceLock::new();
    PERMITS.get_or_init(|| {
        let n = std::thread::available_parallelism()
            .map(|n| n.get())
            .unwrap_or(4);
        Semaphore::new(n.clamp(2, 8))
    })
}

/// Decodes an image and rotates it according to its EXIF orientation.
pub fn load_oriented(path: &Path) -> Result<DynamicImage, BoxError> {
    if is_heif(path) {
        return codec::decode_oriented(Cursor::new(heif_to_jpeg(path)?));
    }
    codec::decode_oriented(BufReader::new(File::open(path)?))
}

/// Like [`load_oriented`], but also returns the EXIF data and the color profile.
/// For HEIC both come from the JPEG produced by `sips`, which carries them over.
pub fn load_for_save(path: &Path) -> Result<Decoded, BoxError> {
    if is_heif(path) {
        return codec::decode(Cursor::new(heif_to_jpeg(path)?));
    }
    codec::decode(BufReader::new(File::open(path)?))
}

pub fn is_heif(path: &Path) -> bool {
    matches!(
        path.extension()
            .and_then(|e| e.to_str())
            .map(|e| e.to_ascii_lowercase())
            .as_deref(),
        Some("heic" | "heif")
    )
}

/// Converts HEIC/HEIF to JPEG. On macOS with the system tool `sips`.
#[cfg(target_os = "macos")]
fn heif_to_jpeg(path: &Path) -> Result<Vec<u8>, BoxError> {
    let out = std::env::temp_dir().join(format!(
        "photowrench-{}-{}.jpg",
        std::process::id(),
        cache_key(path, 0)?
    ));
    let status = std::process::Command::new("/usr/bin/sips")
        .args(["-s", "format", "jpeg", "-s", "formatOptions", "95"])
        .arg(path)
        .arg("--out")
        .arg(&out)
        .stdout(std::process::Stdio::null())
        .stderr(std::process::Stdio::null())
        .status()?;
    let data = std::fs::read(&out);
    let _ = std::fs::remove_file(&out);
    if !status.success() {
        return Err(crate::i18n::tr(crate::i18n::Msg::HeicConvertFailed).into());
    }
    Ok(data?)
}

#[cfg(not(target_os = "macos"))]
fn heif_to_jpeg(_path: &Path) -> Result<Vec<u8>, BoxError> {
    Err(crate::i18n::tr(crate::i18n::Msg::HeicOpenUnsupported).into())
}

/// Cache key from path, file size, modification time and target size.
fn cache_key(path: &Path, size: u32) -> Result<String, BoxError> {
    let meta = std::fs::metadata(path)?;
    let mut h = DefaultHasher::new();
    path.hash(&mut h);
    meta.len().hash(&mut h);
    meta.modified()?.hash(&mut h);
    size.hash(&mut h);
    Ok(format!("{:016x}", h.finish()))
}

/// Returns the image as JPEG with an edge length of at most `size` pixels (0 = full size).
/// Results are stored in the cache folder and read from there next time.
pub fn render(path: &Path, size: u32, cache_dir: &Path) -> Result<Vec<u8>, BoxError> {
    let cached = cache_dir.join(format!("{}.jpg", cache_key(path, size)?));
    if let Ok(data) = std::fs::read(&cached) {
        return Ok(data);
    }

    let img = load_oriented(path)?;
    let img = if size > 0 && (img.width() > size || img.height() > size) {
        if size <= THUMB_SIZE {
            img.thumbnail(size, size)
        } else {
            img.resize(size, size, image::imageops::FilterType::Triangle)
        }
    } else {
        img
    };
    let data = codec::encode_jpeg(&img, if size == 0 { 92 } else { 85 })?;

    if std::fs::create_dir_all(cache_dir).is_ok() {
        let tmp = cached.with_extension("tmp");
        if std::fs::write(&tmp, &data).is_ok() {
            let _ = std::fs::rename(&tmp, &cached);
        }
    }
    Ok(data)
}

/// Fullscreen uses the source bytes for common browser formats. For other codecs
/// preserve oriented pixels without another lossy JPEG encoding.
fn viewer_image(path: &Path) -> Result<(&'static str, Vec<u8>), BoxError> {
    if is_heif(path) {
        return Ok(("image/jpeg", heif_to_jpeg(path)?));
    }
    let format = image::ImageReader::open(path)?
        .with_guessed_format()?
        .format();
    match format {
        Some(image::ImageFormat::Jpeg) => Ok(("image/jpeg", std::fs::read(path)?)),
        Some(image::ImageFormat::Png) => Ok(("image/png", std::fs::read(path)?)),
        Some(image::ImageFormat::WebP) => Ok(("image/webp", std::fs::read(path)?)),
        _ => {
            let mut out = Cursor::new(Vec::new());
            load_oriented(path)?.write_to(&mut out, image::ImageFormat::Png)?;
            Ok(("image/png", out.into_inner()))
        }
    }
}

/// Path and size from a URL like `pwimg://localhost/%2FUsers%2F...jpg?s=512`.
fn parse_request(uri: &tauri::http::Uri) -> Option<(PathBuf, u32)> {
    let raw = uri.path().trim_start_matches('/');
    let path = percent_encoding::percent_decode_str(raw)
        .decode_utf8()
        .ok()?
        .to_string();
    let size = uri
        .query()
        .and_then(|q| q.split('&').find_map(|kv| kv.strip_prefix("s=")))
        .and_then(|s| s.parse().ok())
        .unwrap_or(THUMB_SIZE);
    Some((PathBuf::from(path), size))
}

/// Allows only images that sit directly in the opened folder.
pub fn is_allowed<R: Runtime>(app: &AppHandle<R>, path: &Path) -> bool {
    let Some(root) = app
        .state::<OpenFolder>()
        .0
        .lock()
        .ok()
        .and_then(|g| g.clone())
    else {
        return false;
    };
    let Ok(canonical) = path.canonicalize() else {
        return false;
    };
    canonical.parent() == Some(root.as_path()) && is_image(&canonical)
}

fn response(status: StatusCode, mime: &str, body: Vec<u8>) -> Response<Vec<u8>> {
    Response::builder()
        .status(status)
        .header(header::CONTENT_TYPE, mime)
        .header(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*")
        .header(header::CACHE_CONTROL, "max-age=3600")
        .body(body)
        .unwrap()
}

/// Handles a request to `pwimg://`.
pub fn handle<R: Runtime>(
    app: AppHandle<R>,
    request: Request<Vec<u8>>,
    responder: tauri::UriSchemeResponder,
) {
    tauri::async_runtime::spawn(async move {
        let Some((path, size)) = parse_request(request.uri()) else {
            responder.respond(response(
                StatusCode::BAD_REQUEST,
                "text/plain",
                b"bad request".to_vec(),
            ));
            return;
        };
        if !is_allowed(&app, &path) {
            responder.respond(response(
                StatusCode::FORBIDDEN,
                "text/plain",
                b"forbidden".to_vec(),
            ));
            return;
        }
        let cache_dir = app
            .path()
            .app_cache_dir()
            .map(|d| d.join("images"))
            .unwrap_or_else(|_| std::env::temp_dir().join("photowrench-cache"));

        let _permit = decode_permits().acquire().await;
        let original = size == 0
            && request
                .uri()
                .query()
                .is_some_and(|q| q.split('&').any(|kv| kv == "original=1"));
        let result = tauri::async_runtime::spawn_blocking(move || {
            if original {
                viewer_image(&path)
            } else {
                render(&path, size, &cache_dir).map(|data| ("image/jpeg", data))
            }
        })
        .await;
        let resp = match result {
            Ok(Ok((mime, data))) => response(StatusCode::OK, mime, data),
            Ok(Err(e)) => response(
                StatusCode::UNPROCESSABLE_ENTITY,
                "text/plain",
                e.to_string().into_bytes(),
            ),
            Err(e) => response(
                StatusCode::INTERNAL_SERVER_ERROR,
                "text/plain",
                e.to_string().into_bytes(),
            ),
        };
        responder.respond(resp);
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_path_and_size() {
        let uri: tauri::http::Uri = "pwimg://localhost/%2FUsers%2Fme%2FIMG%201.jpg?s=2048"
            .parse()
            .unwrap();
        let (path, size) = parse_request(&uri).unwrap();
        assert_eq!(path, PathBuf::from("/Users/me/IMG 1.jpg"));
        assert_eq!(size, 2048);
    }

    #[test]
    fn viewer_preserves_original_bytes_and_fallback_dimensions() {
        let dir = std::env::temp_dir().join(format!("pw-view-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        for ext in ["jpg", "png", "webp", "bmp"] {
            let file = dir.join(format!("photo.{ext}"));
            DynamicImage::new_rgb8(123, 80).save(&file).unwrap();
            let (mime, data) = viewer_image(&file).unwrap();
            if ext == "bmp" {
                assert_eq!(mime, "image/png");
            } else {
                assert_eq!(data, std::fs::read(file).unwrap());
            }
            let image = image::load_from_memory(&data).unwrap();
            assert_eq!((image.width(), image.height()), (123, 80));
        }
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn renders_and_caches_thumbnail() {
        let dir = std::env::temp_dir().join(format!("pw-test-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let src = dir.join("test.png");
        DynamicImage::new_rgb8(1200, 800).save(&src).unwrap();
        let cache = dir.join("cache");

        let data = render(&src, 300, &cache).unwrap();
        let thumb = image::load_from_memory(&data).unwrap();
        assert_eq!((thumb.width(), thumb.height()), (300, 200));
        assert_eq!(std::fs::read_dir(&cache).unwrap().count(), 1);

        let _ = std::fs::remove_dir_all(&dir);
    }
}

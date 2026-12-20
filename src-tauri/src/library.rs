//! Scans folders and reads image information (EXIF).

use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use serde::Serialize;

/// File extensions the app recognises as images (lower case).
pub const IMAGE_EXTENSIONS: &[&str] = &[
    "jpg", "jpeg", "png", "heic", "heif", "tif", "tiff", "webp", "gif", "bmp",
];

/// The currently opened folder. Images are only served from this folder.
#[derive(Default)]
pub struct OpenFolder(pub Mutex<Option<PathBuf>>);

#[derive(Serialize, Clone, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ImageEntry {
    pub path: String,
    pub name: String,
    pub size: u64,
    /// Modification time in milliseconds since 1970.
    pub modified: u64,
}

#[derive(Serialize, Default, Debug)]
#[serde(rename_all = "camelCase")]
pub struct ImageInfo {
    pub width: Option<u32>,
    pub height: Option<u32>,
    pub date_taken: Option<String>,
    pub camera: Option<String>,
    pub lens: Option<String>,
    pub focal_length: Option<String>,
    pub focal_length_35mm: Option<u32>,
    pub aperture: Option<String>,
    pub exposure_time: Option<String>,
    pub iso: Option<u32>,
}

pub fn is_image(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| IMAGE_EXTENSIONS.contains(&e.to_ascii_lowercase().as_str()))
        .unwrap_or(false)
}

/// Lists all images of a folder (not recursive), sorted by file name.
pub fn scan_folder(dir: &Path) -> std::io::Result<Vec<ImageEntry>> {
    let mut entries = Vec::new();
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') || !is_image(&path) {
            continue;
        }
        let meta = match entry.metadata() {
            Ok(m) if m.is_file() => m,
            _ => continue,
        };
        let modified = meta
            .modified()
            .ok()
            .and_then(|t| t.duration_since(UNIX_EPOCH).ok())
            .map(|d| d.as_millis() as u64)
            .unwrap_or(0);
        entries.push(ImageEntry {
            path: path.to_string_lossy().to_string(),
            name,
            size: meta.len(),
            modified,
        });
    }
    entries.sort_by_key(|e| natural_key(&e.name));
    Ok(entries)
}

/// Sort key that compares numbers numerically (IMG_2.jpg before IMG_10.jpg).
fn natural_key(name: &str) -> Vec<(u8, u64, String)> {
    let mut key = Vec::new();
    let mut chars = name.chars().peekable();
    while let Some(&c) = chars.peek() {
        if c.is_ascii_digit() {
            let mut num = String::new();
            while let Some(&d) = chars.peek() {
                if !d.is_ascii_digit() {
                    break;
                }
                num.push(d);
                chars.next();
            }
            key.push((0, num.parse().unwrap_or(u64::MAX), String::new()));
        } else {
            let mut text = String::new();
            while let Some(&d) = chars.peek() {
                if d.is_ascii_digit() {
                    break;
                }
                text.extend(d.to_lowercase());
                chars.next();
            }
            key.push((1, 0, text));
        }
    }
    key
}

/// Reads the image size and the most important EXIF data. Missing values stay empty.
pub fn read_info(path: &Path) -> ImageInfo {
    let mut info = ImageInfo::default();

    let exif = File::open(path).ok().and_then(|f| {
        exif::Reader::new()
            .read_from_container(&mut BufReader::new(f))
            .ok()
    });

    let mut rotated = false;
    if let Some(exif) = &exif {
        use exif::{In, Tag, Value};
        let text = |tag: Tag| {
            exif.get_field(tag, In::PRIMARY)
                .map(|f| {
                    f.display_value()
                        .to_string()
                        .trim_matches('"')
                        .trim()
                        .to_string()
                })
                .filter(|s| !s.is_empty())
        };
        let uint = |tag: Tag| {
            exif.get_field(tag, In::PRIMARY)
                .and_then(|f| f.value.get_uint(0))
        };

        info.date_taken = text(Tag::DateTimeOriginal).or_else(|| text(Tag::DateTime));
        info.camera = match (text(Tag::Make), text(Tag::Model)) {
            (Some(make), Some(model)) if model.starts_with(&make) => Some(model),
            (Some(make), Some(model)) => Some(format!("{make} {model}")),
            (make, model) => model.or(make),
        };
        info.lens = text(Tag::LensModel);
        info.focal_length =
            exif.get_field(Tag::FocalLength, In::PRIMARY)
                .and_then(|f| match &f.value {
                    Value::Rational(v) if !v.is_empty() => Some(format!("{:.1} mm", v[0].to_f64())),
                    _ => None,
                });
        info.focal_length_35mm = uint(Tag::FocalLengthIn35mmFilm);
        info.aperture = exif
            .get_field(Tag::FNumber, In::PRIMARY)
            .and_then(|f| match &f.value {
                Value::Rational(v) if !v.is_empty() => Some(format!("f/{:.1}", v[0].to_f64())),
                _ => None,
            });
        info.exposure_time = text(Tag::ExposureTime).map(|s| format!("{s} s"));
        info.iso = uint(Tag::PhotographicSensitivity);
        info.width = uint(Tag::PixelXDimension);
        info.height = uint(Tag::PixelYDimension);
        rotated = matches!(uint(Tag::Orientation), Some(5..=8));
    }

    if let Ok((w, h)) = image::image_dimensions(path) {
        info.width = Some(w);
        info.height = Some(h);
    }
    if rotated {
        std::mem::swap(&mut info.width, &mut info.height);
    }
    info
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn natural_sort_orders_numbers_numerically() {
        let mut names = vec!["IMG_10.jpg", "img_2.jpg", "IMG_1.jpg", "Beach.png"];
        names.sort_by_key(|n| natural_key(n));
        assert_eq!(
            names,
            vec!["Beach.png", "IMG_1.jpg", "img_2.jpg", "IMG_10.jpg"]
        );
    }

    #[test]
    fn recognizes_image_extensions() {
        assert!(is_image(Path::new("/a/IMG_0001.HEIC")));
        assert!(is_image(Path::new("/a/foto.jpeg")));
        assert!(!is_image(Path::new("/a/notes.txt")));
        assert!(!is_image(Path::new("/a/noext")));
    }
}

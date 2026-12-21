//! Scans folders and reads image information (EXIF, parsed by the core).

use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use photowrench_core::metadata::{self, ImageInfo};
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
    match File::open(path) {
        Ok(f) => metadata::read_info(BufReader::new(f)),
        Err(_) => ImageInfo::default(),
    }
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

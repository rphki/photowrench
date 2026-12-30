//! Scans folders and reads image information (EXIF, parsed by the core).

use std::fs::File;
use std::io::BufReader;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use photowrench_core::metadata::{self, ImageInfo};
use serde::Serialize;
#[cfg(windows)]
use windows_sys::Win32::Storage::FileSystem::{GetDriveTypeW, GetLogicalDrives};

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

#[derive(Serialize)]
pub struct Directory {
    path: String,
    name: String,
}

impl Directory {
    pub fn path(&self) -> &str {
        &self.path
    }

    pub fn new(path: &Path, name: impl Into<String>) -> Self {
        Directory {
            path: path.to_string_lossy().into_owned(),
            name: name.into(),
        }
    }
}

#[derive(Serialize)]
pub struct Listing {
    folder: String,
    directories: Vec<Directory>,
    pub images: Vec<ImageEntry>,
}

/// Connected drives with their names, for the folder tree. The tree asks every few seconds.
pub fn drives() -> Vec<(PathBuf, String)> {
    #[cfg(windows)]
    {
        // SAFETY: takes no arguments.
        let letters = unsafe { GetLogicalDrives() };
        ('A'..='Z')
            .enumerate()
            .skip(2) // Floppy disks
            .filter(|(bit, _)| letters & (1 << bit) != 0)
            .map(|(_, letter)| (PathBuf::from(format!("{letter}:\\")), format!("{letter}:")))
            .filter(|(path, _)| is_ready(path))
            .collect()
    }
    #[cfg(not(windows))]
    {
        let user = std::env::var("USER").unwrap_or_default();
        let parents = if cfg!(target_os = "macos") {
            vec!["/Volumes".to_string()]
        } else {
            vec![format!("/media/{user}"), format!("/run/media/{user}")]
        };
        let mut drives: Vec<_> = parents
            .iter()
            .filter_map(|parent| std::fs::read_dir(parent).ok())
            .flat_map(|entries| entries.flatten())
            .map(|entry| (entry.path(), entry.file_name().to_string_lossy().into()))
            .collect();
        drives.sort();
        if !cfg!(target_os = "macos") {
            drives.push(("/".into(), "/".into()));
        }
        drives
    }
}

/// Card readers keep their letter without a card, and a locked drive has one before it can be read.
/// Network drives count as ready, as an unreachable server would block for a long time.
#[cfg(windows)]
fn is_ready(drive: &Path) -> bool {
    use std::os::windows::ffi::OsStrExt;
    const DRIVE_REMOTE: u32 = 4;
    let root: Vec<u16> = drive.as_os_str().encode_wide().chain([0]).collect();
    // SAFETY: `root` ends with a zero and outlives the call.
    let kind = unsafe { GetDriveTypeW(root.as_ptr()) };
    kind == DRIVE_REMOTE || drive.is_dir()
}

/// Subfolders for the folder tree, sorted like in the overview.
pub fn subfolders(dir: &Path) -> std::io::Result<Vec<Directory>> {
    let mut directories: Vec<_> = std::fs::read_dir(dir)?
        .flatten()
        .filter(|entry| entry.file_type().is_ok_and(|kind| kind.is_dir()))
        .map(|entry| Directory::new(&entry.path(), entry.file_name().to_string_lossy()))
        .filter(|dir| !dir.name.starts_with('.'))
        .collect();
    directories.sort_by_key(|dir| natural_key(&dir.name));
    Ok(directories)
}

/// List immediate children only. The caller passes a canonical directory path.
pub fn scan_folder(dir: &Path) -> std::io::Result<Listing> {
    let mut directories = Vec::new();
    let mut images = Vec::new();
    for entry in std::fs::read_dir(dir)? {
        let entry = entry?;
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if entry.file_type().is_ok_and(|kind| kind.is_dir()) {
            directories.push(Directory {
                path: path.to_string_lossy().into_owned(),
                name,
            });
            continue;
        }
        if !is_image(&path) {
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
        images.push(ImageEntry {
            path: path.to_string_lossy().to_string(),
            name,
            size: meta.len(),
            modified,
        });
    }
    images.sort_by_key(|e| natural_key(&e.name));
    directories.sort_by_key(|e| natural_key(&e.name));
    if let Some(parent) = dir.parent() {
        directories.insert(
            0,
            Directory {
                path: parent.to_string_lossy().into_owned(),
                name: "..".into(),
            },
        );
    }
    Ok(Listing {
        folder: dir.to_string_lossy().into_owned(),
        directories,
        images,
    })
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

/// EXIF dates taken, in the order of `paths`. Reads in parallel, as folders can hold thousands.
pub fn dates_taken(paths: &[PathBuf]) -> Vec<Option<String>> {
    let read = |path: &PathBuf| metadata::read_date_taken(BufReader::new(File::open(path).ok()?));
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get().clamp(2, 8));
    let chunk = paths.len().div_ceil(threads).max(1);
    std::thread::scope(|scope| {
        let parts: Vec<_> = paths
            .chunks(chunk)
            .map(|part| scope.spawn(move || part.iter().map(read).collect::<Vec<_>>()))
            .collect();
        parts
            .into_iter()
            .flat_map(|part| part.join().unwrap_or_default())
            .collect()
    })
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
    fn listing_separates_folders_and_images() {
        let dir = std::env::temp_dir().join(format!("pw-listing-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        for name in ["Trip10", "Trip2", ".hidden", "folder.jpg"] {
            std::fs::create_dir(dir.join(name)).unwrap();
        }
        for name in [
            "10.jpg",
            "2.png",
            ".hidden.jpg",
            "notes.txt",
            "Trip2/nested.jpg",
        ] {
            File::create(dir.join(name)).unwrap();
        }
        let listing = scan_folder(&dir).unwrap();
        let child = scan_folder(&dir.join("Trip10")).unwrap();
        let tree = subfolders(&dir).unwrap();
        let tree: Vec<_> = tree.iter().map(|d| d.name.as_str()).collect();
        std::fs::remove_dir_all(&dir).unwrap();
        assert_eq!(
            listing
                .directories
                .iter()
                .map(|d| d.name.as_str())
                .collect::<Vec<_>>(),
            ["..", "folder.jpg", "Trip2", "Trip10"]
        );
        assert_eq!(
            listing
                .images
                .iter()
                .map(|i| i.name.as_str())
                .collect::<Vec<_>>(),
            ["2.png", "10.jpg"]
        );
        assert_eq!(tree, ["folder.jpg", "Trip2", "Trip10"]);
        assert_eq!(child.directories[0].path, listing.folder);
        assert!(child.images.is_empty());
    }

    #[test]
    fn recognizes_image_extensions() {
        assert!(is_image(Path::new("/a/IMG_0001.HEIC")));
        assert!(is_image(Path::new("/a/foto.jpeg")));
        assert!(!is_image(Path::new("/a/notes.txt")));
        assert!(!is_image(Path::new("/a/noext")));
    }
}

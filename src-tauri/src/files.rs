//! File actions of the overview: rename an image and move it to the system trash.

use std::path::{Path, PathBuf};

use crate::i18n::{Msg, tr, tr_with};

/// Renames an image inside its folder and returns the new path. The extension stays; an existing
/// file is never replaced.
pub fn rename(path: &Path, stem: &str) -> Result<PathBuf, String> {
    let stem = stem.trim();
    if !is_valid_stem(stem) {
        return Err(tr(Msg::NameInvalid).into());
    }
    let name = match path.extension() {
        Some(ext) => format!("{stem}.{}", ext.to_string_lossy()),
        None => stem.to_string(),
    };
    let dest = path.with_file_name(&name);
    if dest == path {
        return Ok(dest);
    }
    // symlink_metadata also sees dangling links.
    if dest.symlink_metadata().is_ok() && !is_case_change(path, &dest) {
        return Err(tr_with(Msg::NameTaken, name));
    }
    std::fs::rename(path, &dest).map_err(|e| tr_with(Msg::RenameFailed, e))?;
    Ok(dest)
}

/// Moves an image to the trash. Fails instead of deleting it where there is no trash.
pub fn trash(path: &Path) -> Result<(), String> {
    #[allow(unused_mut)]
    let mut context = trash::TrashContext::new();
    // The default asks for permission to control Finder.
    #[cfg(target_os = "macos")]
    {
        use trash::macos::{DeleteMethod, TrashContextExtMacos};
        context.set_delete_method(DeleteMethod::NsFileManager);
    }
    context
        .delete(path)
        .map_err(|e| tr_with(Msg::TrashFailed, e))
}

/// `img.jpg` → `IMG.jpg` on a file system that ignores case: the target "exists", but it is the
/// same file.
fn is_case_change(from: &Path, to: &Path) -> bool {
    let lower = |p: &Path| p.file_name().map(|n| n.to_string_lossy().to_lowercase());
    lower(from) == lower(to)
        && matches!((from.canonicalize(), to.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

/// A leading dot would hide the image. Windows forbids more characters and some device names.
fn is_valid_stem(stem: &str) -> bool {
    let forbidden = if cfg!(windows) { "/\\:*?\"<>|" } else { "/\\:" };
    !stem.is_empty()
        && !stem.starts_with('.')
        && !stem
            .chars()
            .any(|c| c.is_control() || forbidden.contains(c))
        && !(cfg!(windows) && is_device_name(stem))
}

fn is_device_name(stem: &str) -> bool {
    let base = stem
        .split('.')
        .next()
        .unwrap_or_default()
        .trim_end()
        .to_ascii_uppercase();
    matches!(base.as_str(), "CON" | "PRN" | "AUX" | "NUL")
        || (base.len() == 4
            && (base.starts_with("COM") || base.starts_with("LPT"))
            && base.ends_with(|c: char| ('1'..='9').contains(&c)))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renames_without_replacing_files() {
        let dir = std::env::temp_dir().join(format!("pw-rename-{}", std::process::id()));
        std::fs::create_dir(&dir).unwrap();
        let old = dir.join("IMG_1.JPG");
        std::fs::write(&old, "one").unwrap();
        std::fs::write(dir.join("taken.JPG"), "two").unwrap();

        assert!(rename(&old, "taken").is_err());
        for invalid in ["", "  ", ".hidden", "a/b", "a\\b", "a:b", "a\nb"] {
            assert!(rename(&old, invalid).is_err(), "{invalid:?}");
        }
        assert_eq!(rename(&old, "IMG_1").unwrap(), old);
        assert_eq!(
            std::fs::read_to_string(dir.join("taken.JPG")).unwrap(),
            "two"
        );

        let new = rename(&old, " Beach v1.2 ").unwrap();
        assert_eq!(new, dir.join("Beach v1.2.JPG"));
        assert_eq!(std::fs::read_to_string(&new).unwrap(), "one");
        assert!(!old.exists());

        let upper = rename(&new, "BEACH v1.2").unwrap();
        assert_eq!(std::fs::read_to_string(&upper).unwrap(), "one");
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn knows_windows_device_names() {
        for name in ["con", "NUL.old", "COM1", "lpt9"] {
            assert!(is_device_name(name), "{name}");
        }
        for name in ["contact", "COM", "COM10", "photo"] {
            assert!(!is_device_name(name), "{name}");
        }
    }
}

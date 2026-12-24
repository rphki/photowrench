//! File actions of the overview: rename images and move them to the system trash.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use crate::i18n::{Msg, tr, tr_with};
use crate::relocate::{Undo, exists, file_name, is_case_change, relocate};

/// Renames an image inside its folder and returns the new path. The extension stays; an existing
/// file is never replaced.
pub fn rename(path: &Path, stem: &str) -> Result<PathBuf, String> {
    let dest = renamed(path, stem)?;
    if dest == path {
        return Ok(dest);
    }
    if exists(&dest) && !is_case_change(path, &dest) {
        return Err(tr_with(Msg::NameTaken, file_name(&dest)));
    }
    std::fs::rename(path, &dest).map_err(|e| tr_with(Msg::RenameFailed, e))?;
    Ok(dest)
}

/// Renames images of one folder, each to its new name without the extension. All or none; the
/// images may take each other's names.
pub fn rename_all(files: &[(PathBuf, String)]) -> Result<Undo, String> {
    let key = |path: &Path| file_name(path).to_lowercase();
    let old: HashSet<_> = files.iter().map(|(path, _)| key(path)).collect();
    let mut new = HashSet::new();
    let mut moves = Vec::new();
    for (path, stem) in files {
        let dest = renamed(path, stem)?;
        let taken = exists(&dest) && !old.contains(&key(&dest));
        if taken || !new.insert(key(&dest)) {
            return Err(tr_with(Msg::NameTaken, file_name(&dest)));
        }
        moves.push((path.clone(), dest));
    }
    relocate(&moves).map_err(|e| tr_with(Msg::RenameFailed, e))?;
    Ok(Undo {
        files: moves.into_iter().map(|(from, to)| (to, from)).collect(),
        created: None,
    })
}

/// `path` with the new name `stem`, the extension stays.
fn renamed(path: &Path, stem: &str) -> Result<PathBuf, String> {
    let stem = stem.trim();
    if !is_valid_stem(stem) {
        return Err(tr(Msg::NameInvalid).into());
    }
    Ok(match path.extension() {
        Some(ext) => path.with_file_name(format!("{stem}.{}", ext.to_string_lossy())),
        None => path.with_file_name(stem),
    })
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

/// A leading dot would hide the image. Windows forbids more characters and some device names.
pub fn is_valid_stem(stem: &str) -> bool {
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
    fn renames_many_at_once() {
        let dir = crate::relocate::test_folder("rename-all", &["b.jpg", "a.JPG", "other.jpg"]);
        let to = |names: [&str; 2]| {
            let files = [dir.join("b.jpg"), dir.join("a.JPG")];
            files
                .into_iter()
                .zip(names.map(String::from))
                .collect::<Vec<_>>()
        };
        for names in [["other", "y"], ["x", "a/b"], ["x", "x"]] {
            assert!(rename_all(&to(names)).is_err(), "{names:?}");
        }
        let undo = rename_all(&to(["Trip_01", "b"])).unwrap();
        assert_eq!(std::fs::read_to_string(dir.join("b.JPG")).unwrap(), "a.JPG");
        undo.run().unwrap();
        assert!(dir.join("a.JPG").exists() && dir.join("b.jpg").exists());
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

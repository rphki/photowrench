//! Moves or copies images into a subfolder of their folder.

use std::collections::HashSet;
use std::path::{Path, PathBuf};

use serde::Deserialize;

use crate::files::is_valid_stem;
use crate::i18n::{Msg, tr, tr_with};
use crate::relocate::{Undo, copy_file, exists, file_name, free_path, relocate};

#[derive(Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum Mode {
    Move,
    Copy,
}

/// What to do with images whose name is taken in the subfolder.
#[derive(Deserialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub enum OnConflict {
    /// Change nothing and report the conflicts.
    Ask,
    /// Add a number to the new file.
    KeepBoth,
    Skip,
}

pub enum Outcome {
    /// Nothing was changed, as this many names are taken; only with [`OnConflict::Ask`].
    Conflicts(usize),
    /// Names of the images it was done for, and how to undo a move.
    Done(Vec<String>, Option<Undo>),
}

/// Moves or copies `paths`, images directly in `dir`, into its subfolder `name`. All or none.
pub fn transfer(
    dir: &Path,
    paths: &[PathBuf],
    name: &str,
    mode: Mode,
    on_conflict: OnConflict,
) -> Result<Outcome, String> {
    let name = name.trim();
    // Windows drops trailing dots.
    if !is_valid_stem(name) || name.ends_with('.') {
        return Err(tr(Msg::FolderNameInvalid).into());
    }
    let target = dir.join(name);
    let is_new = !exists(&target);
    if !is_new && !target.is_dir() {
        return Err(tr_with(Msg::NameTaken, name));
    }

    let mut planned = HashSet::new();
    let mut files = Vec::new();
    let mut conflicts = 0;
    for from in paths {
        let mut to = target.join(from.file_name().unwrap_or_default());
        let taken = exists(&to);
        if taken {
            conflicts += 1;
            if on_conflict == OnConflict::Skip {
                continue;
            }
        }
        // `a.jpg` may just have been planned as `a 2.jpg`.
        if taken || planned.contains(&to) {
            to = free_path(&to, &planned);
        }
        planned.insert(to.clone());
        files.push((from.clone(), to));
    }
    if conflicts > 0 && on_conflict == OnConflict::Ask {
        return Ok(Outcome::Conflicts(conflicts));
    }
    if files.is_empty() {
        return Ok(Outcome::Done(Vec::new(), None));
    }

    if is_new {
        std::fs::create_dir(&target).map_err(|e| tr_with(Msg::TransferFailed, e))?;
    }
    let result = match mode {
        Mode::Move => relocate(&files),
        Mode::Copy => copy(&files),
    };
    if let Err(e) = result {
        if is_new {
            // Only succeeds if it is empty.
            let _ = std::fs::remove_dir(&target);
        }
        return Err(tr_with(Msg::TransferFailed, e));
    }
    let done = files.iter().map(|(from, _)| file_name(from)).collect();
    let undo = (mode == Mode::Move).then(|| Undo {
        files: files.into_iter().map(|(from, to)| (to, from)).collect(),
        created: is_new.then_some(target),
    });
    Ok(Outcome::Done(done, undo))
}

/// After an error the copies made so far are removed.
fn copy(files: &[(PathBuf, PathBuf)]) -> Result<(), String> {
    for (i, (from, to)) in files.iter().enumerate() {
        if let Err(e) = copy_file(from, to) {
            for (_, made) in &files[..i] {
                let _ = std::fs::remove_file(made);
            }
            return Err(format!("{}: {e}", file_name(from)));
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::relocate::test_folder;

    fn done(result: Result<Outcome, String>) -> (Vec<String>, Option<Undo>) {
        match result.unwrap() {
            Outcome::Done(names, undo) => (names, undo),
            Outcome::Conflicts(n) => panic!("{n} conflicts"),
        }
    }

    fn read(path: PathBuf) -> String {
        std::fs::read_to_string(path).unwrap()
    }

    #[test]
    fn moves_and_undoes() {
        let dir = test_folder("transfer", &["a.jpg", "b.jpg", "c.jpg"]);
        let paths = [dir.join("a.jpg"), dir.join("b.jpg")];
        let (names, undo) = done(transfer(
            &dir,
            &paths,
            " Selection ",
            Mode::Move,
            OnConflict::Ask,
        ));
        assert_eq!(names, ["a.jpg", "b.jpg"]);
        assert_eq!(read(dir.join("Selection/a.jpg")), "a.jpg");
        assert!(!paths[0].exists() && dir.join("c.jpg").exists());

        // An image that meanwhile took the old name is not replaced; undo works afterwards.
        let undo = undo.unwrap();
        std::fs::write(&paths[1], "new").unwrap();
        assert!(undo.run().is_err());
        assert_eq!(read(paths[1].clone()), "new");
        assert!(dir.join("Selection/a.jpg").exists());
        std::fs::remove_file(&paths[1]).unwrap();
        undo.run().unwrap();
        assert_eq!(read(paths[1].clone()), "b.jpg");
        assert!(!dir.join("Selection").exists());
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn never_replaces_files() {
        let dir = test_folder("conflict", &["a.jpg", "a 3.jpg", "b.jpg"]);
        std::fs::create_dir(dir.join("B")).unwrap();
        std::fs::write(dir.join("B/a.jpg"), "old").unwrap();
        std::fs::write(dir.join("B/a 2.jpg"), "old 2").unwrap();
        let paths = [dir.join("a.jpg"), dir.join("a 3.jpg"), dir.join("b.jpg")];

        let asked = transfer(&dir, &paths, "B", Mode::Copy, OnConflict::Ask).unwrap();
        assert!(matches!(asked, Outcome::Conflicts(1)));
        assert!(!dir.join("B/b.jpg").exists());

        let (names, undo) = done(transfer(
            &dir,
            &paths,
            "B",
            Mode::Copy,
            OnConflict::KeepBoth,
        ));
        assert_eq!(names, ["a.jpg", "a 3.jpg", "b.jpg"]);
        assert!(undo.is_none());
        for (name, content) in [
            ("a.jpg", "old"),
            ("a 2.jpg", "old 2"),
            ("a 3.jpg", "a.jpg"),
            ("a 3 2.jpg", "a 3.jpg"),
        ] {
            assert_eq!(read(dir.join("B").join(name)), content);
        }
        let date = |p: PathBuf| std::fs::metadata(p).unwrap().modified().unwrap();
        assert_eq!(date(dir.join("B/a 3.jpg")), date(dir.join("a.jpg")));

        let (skipped, _) = done(transfer(&dir, &paths, "B", Mode::Move, OnConflict::Skip));
        assert!(skipped.is_empty());
        assert!(paths.iter().all(|p| p.exists()));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn rejects_other_places() {
        let dir = test_folder("places", &["a.jpg", "file"]);
        for name in ["", "..", "a/b", ".hidden", "end.", "file"] {
            let paths = [dir.join("a.jpg")];
            let result = transfer(&dir, &paths, name, Mode::Move, OnConflict::Ask);
            assert!(result.is_err(), "{name:?}");
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}

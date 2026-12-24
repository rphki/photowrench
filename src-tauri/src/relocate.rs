//! Moves several files at once, all or none, and undoes the last such change.

use std::collections::HashSet;
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use crate::i18n::{Msg, tr_with};

/// The last change, for undo. Kept here so that the frontend cannot pass arbitrary paths.
#[derive(Default)]
pub struct LastChange(pub Mutex<Option<Undo>>);

pub struct Undo {
    /// Current and previous path of each file.
    pub files: Vec<(PathBuf, PathBuf)>,
    /// A folder the change created.
    pub created: Option<PathBuf>,
}

impl Undo {
    pub fn run(&self) -> Result<(), String> {
        relocate(&self.files).map_err(|e| tr_with(Msg::UndoFailed, e))?;
        if let Some(folder) = &self.created {
            // Only succeeds if it is empty.
            let _ = std::fs::remove_dir(folder);
        }
        Ok(())
    }
}

/// Moves each file from the first to the second path. The targets may be names of other files in
/// the list, but no other file is ever replaced. After an error everything is back in place.
pub fn relocate(files: &[(PathBuf, PathBuf)]) -> Result<(), String> {
    let mut steps = Vec::new();
    let result = run(files, &mut steps);
    if result.is_err() {
        for (from, to) in steps.iter().rev() {
            let _ = move_file(to, from);
        }
    }
    result
}

fn run(files: &[(PathBuf, PathBuf)], steps: &mut Vec<(PathBuf, PathBuf)>) -> Result<(), String> {
    let targets: HashSet<_> = files.iter().map(|(_, to)| to.clone()).collect();
    // Current path, target, and whether the file was put aside.
    let mut pending: Vec<_> = files
        .iter()
        .filter(|(from, to)| from != to)
        .map(|(from, to)| (from.clone(), to.clone(), false))
        .collect();
    let mut step = |from: &Path, to: &Path| {
        move_file(from, to).map_err(|e| format!("{}: {e}", file_name(from)))?;
        steps.push((from.to_path_buf(), to.to_path_buf()));
        Ok::<_, String>(())
    };
    while !pending.is_empty() {
        let mut blocked = Vec::new();
        let count = pending.len();
        for (from, to, aside) in pending {
            if exists(&to) && !is_case_change(&from, &to) {
                blocked.push((from, to, aside));
            } else {
                step(&from, &to)?;
            }
        }
        if blocked.len() == count {
            // The files wait for each other, as in a swap: one gets another name for a moment.
            let Some((from, _, aside)) = blocked.iter_mut().find(|(_, _, aside)| !aside) else {
                return Err(tr_with(Msg::NameTaken, file_name(&blocked[0].1)));
            };
            let free = free_path(from, &targets);
            step(from, &free)?;
            *from = free;
            *aside = true;
        }
        // Names moved up by one become free from the end.
        blocked.reverse();
        pending = blocked;
    }
    Ok(())
}

/// Also sees dangling links.
pub fn exists(path: &Path) -> bool {
    path.symlink_metadata().is_ok()
}

pub fn file_name(path: &Path) -> String {
    path.file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default()
}

/// `img.jpg` → `IMG.jpg` on a file system that ignores case: the target "exists", but it is the
/// same file.
pub fn is_case_change(from: &Path, to: &Path) -> bool {
    file_name(from).to_lowercase() == file_name(to).to_lowercase()
        && matches!((from.canonicalize(), to.canonicalize()), (Ok(a), Ok(b)) if a == b)
}

/// `IMG_1.jpg` → `IMG_1 2.jpg`, or the next number that is neither used nor `reserved`.
pub fn free_path(path: &Path, reserved: &HashSet<PathBuf>) -> PathBuf {
    let part = |s: Option<&std::ffi::OsStr>| s.map(|s| s.to_string_lossy().into_owned());
    let stem = part(path.file_stem()).unwrap_or_default();
    let ext = part(path.extension())
        .map(|e| format!(".{e}"))
        .unwrap_or_default();
    (2..)
        .map(|n| path.with_file_name(format!("{stem} {n}{ext}")))
        .find(|p| !exists(p) && !reserved.contains(p))
        .expect("endless range")
}

fn move_file(from: &Path, to: &Path) -> std::io::Result<()> {
    // Checked right before, as `rename` replaces existing files.
    if exists(to) && !is_case_change(from, to) {
        return Err(ErrorKind::AlreadyExists.into());
    }
    match std::fs::rename(from, to) {
        // A subfolder can be a link to another drive.
        Err(e) if e.kind() == ErrorKind::CrossesDevices => {
            copy_file(from, to)?;
            std::fs::remove_file(from)
        }
        result => result,
    }
}

/// Copies with the file date, which not every system does by itself. Replaces nothing.
pub fn copy_file(from: &Path, to: &Path) -> std::io::Result<()> {
    let modified = std::fs::metadata(from)?.modified()?;
    let mut source = std::fs::File::open(from)?;
    let mut target = std::fs::File::create_new(to)?;
    let result = std::io::copy(&mut source, &mut target)
        .and_then(|_| target.set_modified(modified))
        .and_then(|_| target.sync_all());
    if result.is_err() {
        drop(target);
        let _ = std::fs::remove_file(to);
    }
    result
}

/// A test folder in which each file contains its own name.
#[cfg(test)]
pub fn test_folder(name: &str, files: &[&str]) -> PathBuf {
    let dir = std::env::temp_dir().join(format!("pw-{name}-{}", std::process::id()));
    std::fs::create_dir(&dir).unwrap();
    for file in files {
        std::fs::write(dir.join(file), file).unwrap();
    }
    dir
}

#[cfg(test)]
mod tests {
    use super::*;

    fn pairs(dir: &Path, names: &[(&str, &str)]) -> Vec<(PathBuf, PathBuf)> {
        names
            .iter()
            .map(|(from, to)| (dir.join(from), dir.join(to)))
            .collect()
    }

    fn content(dir: &Path) -> Vec<(String, String)> {
        let mut files: Vec<_> = std::fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().path())
            .map(|p| (file_name(&p), std::fs::read_to_string(&p).unwrap()))
            .collect();
        files.sort();
        files
    }

    #[test]
    fn swaps_and_shifts_names() {
        let dir = test_folder("relocate", &["1", "2", "3", "4", "5"]);
        // A swap and a chain.
        let files = pairs(
            &dir,
            &[("1", "2"), ("2", "1"), ("3", "4"), ("4", "5"), ("5", "6")],
        );
        relocate(&files).unwrap();
        let expected = [("1", "2"), ("2", "1"), ("4", "3"), ("5", "4"), ("6", "5")];
        assert_eq!(content(&dir), expected.map(|(a, b)| (a.into(), b.into())));
        std::fs::remove_dir_all(dir).unwrap();
    }

    #[test]
    fn restores_everything_after_an_error() {
        let dir = test_folder("restore", &["1", "2", "3", "other"]);
        let before = content(&dir);
        for last in [("3", "other"), ("missing", "4")] {
            let files = pairs(&dir, &[("1", "2"), ("2", "1"), last]);
            assert!(relocate(&files).is_err());
            assert_eq!(content(&dir), before);
        }
        std::fs::remove_dir_all(dir).unwrap();
    }
}

//! UI language: detected once from the system, used for backend messages and the native menu.
//! The frontend asks for the same language through the `ui_language` command, so webview and
//! backend always agree. English is the base language and the fallback.
//!
//! The texts are not defined here: frontend and backend share the dictionaries in
//! `src/lib/i18n/<lang>.json`. Backend keys start with `backend.`, `menu.` or `about.`.

// Some menu and HEIC messages are only used on macOS.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use std::collections::HashMap;
use std::sync::OnceLock;

use tauri::menu::{
    AboutMetadata, HELP_SUBMENU_ID, Menu, MenuItem, PredefinedMenuItem, Submenu, WINDOW_SUBMENU_ID,
};
use tauri::{AppHandle, Runtime};

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Lang {
    En,
    De,
    Es,
    It,
    Fr,
}

impl Lang {
    pub fn code(self) -> &'static str {
        match self {
            Lang::En => "en",
            Lang::De => "de",
            Lang::Es => "es",
            Lang::It => "it",
            Lang::Fr => "fr",
        }
    }

    fn from_tag(tag: &str) -> Option<Lang> {
        // "de-AT", "de_AT", "de-Latn-AT" → primary subtag "de".
        let primary = tag.split(['-', '_', '.', '@']).next()?.to_ascii_lowercase();
        match primary.as_str() {
            "en" => Some(Lang::En),
            "de" => Some(Lang::De),
            "es" => Some(Lang::Es),
            "it" => Some(Lang::It),
            "fr" => Some(Lang::Fr),
            _ => None,
        }
    }

    /// First supported language in the user's preference order, English if none.
    pub fn pick<'a>(preferred: impl IntoIterator<Item = &'a str>) -> Lang {
        preferred
            .into_iter()
            .find_map(Lang::from_tag)
            .unwrap_or(Lang::En)
    }
}

/// The UI language of this process.
pub fn lang() -> Lang {
    static LANG: OnceLock<Lang> = OnceLock::new();
    *LANG.get_or_init(|| {
        let locales: Vec<String> = sys_locale::get_locales().collect();
        Lang::pick(locales.iter().map(String::as_str))
    })
}

/// Messages the backend shows to the user. `{detail}` is replaced by `tr_with`.
#[derive(Clone, Copy, Debug)]
pub enum Msg {
    FolderNotFound,
    NotAFolder,
    FolderUnreadable,
    ImageNotInFolder,
    NoFolderOpen,
    SaveFailed,
    TargetFolderMissing,
    HeicConvertFailed,
    // Only constructed where HEIC has no `sips` fallback, i.e. outside macOS.
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    HeicOpenUnsupported,
    HeicSaveFailed,
    #[cfg_attr(target_os = "macos", allow(dead_code))]
    HeicSaveUnsupported,
    NameInvalid,
    NameTaken,
    RenameFailed,
    TrashFailed,
    FolderNameInvalid,
    TransferFailed,
    UndoFailed,
    // Menu
    MenuFile,
    MenuEdit,
    MenuView,
    MenuWindow,
    MenuHelp,
    AboutLicense,
}

impl Msg {
    /// Key of the message in the shared dictionaries (`src/lib/i18n/<lang>.json`).
    fn key(self) -> &'static str {
        use Msg::*;
        match self {
            FolderNotFound => "backend.folderNotFound",
            NotAFolder => "backend.notAFolder",
            FolderUnreadable => "backend.folderUnreadable",
            ImageNotInFolder => "backend.imageNotInFolder",
            NoFolderOpen => "backend.noFolderOpen",
            SaveFailed => "backend.saveFailed",
            TargetFolderMissing => "backend.targetFolderMissing",
            HeicConvertFailed => "backend.heicConvertFailed",
            HeicOpenUnsupported => "backend.heicOpenUnsupported",
            HeicSaveFailed => "backend.heicSaveFailed",
            HeicSaveUnsupported => "backend.heicSaveUnsupported",
            NameInvalid => "backend.nameInvalid",
            NameTaken => "backend.nameTaken",
            RenameFailed => "backend.renameFailed",
            TrashFailed => "backend.trashFailed",
            FolderNameInvalid => "backend.folderNameInvalid",
            TransferFailed => "backend.transferFailed",
            UndoFailed => "backend.undoFailed",
            MenuFile => "menu.file",
            MenuEdit => "menu.edit",
            MenuView => "menu.view",
            MenuWindow => "menu.window",
            MenuHelp => "menu.help",
            AboutLicense => "about.license",
        }
    }
}

type Dictionary = HashMap<String, String>;

/// The UI texts, shared with the frontend: one JSON file per language, compiled into the binary.
fn source(lang: Lang) -> &'static str {
    match lang {
        Lang::En => include_str!("../../src/lib/i18n/en.json"),
        Lang::De => include_str!("../../src/lib/i18n/de.json"),
        Lang::Es => include_str!("../../src/lib/i18n/es.json"),
        Lang::It => include_str!("../../src/lib/i18n/it.json"),
        Lang::Fr => include_str!("../../src/lib/i18n/fr.json"),
    }
}

fn parse(lang: Lang) -> Dictionary {
    // The files are checked by the tests below, so a parse error cannot reach a release.
    serde_json::from_str(source(lang)).unwrap_or_default()
}

fn dictionary(lang: Lang) -> &'static Dictionary {
    static EN: OnceLock<Dictionary> = OnceLock::new();
    static ACTIVE: OnceLock<Dictionary> = OnceLock::new();
    if lang == Lang::En {
        EN.get_or_init(|| parse(Lang::En))
    } else {
        ACTIVE.get_or_init(|| parse(lang))
    }
}

/// Text for `key` in the UI language, English if the key is missing, the key itself as last resort.
fn t(key: &'static str) -> &'static str {
    [lang(), Lang::En]
        .into_iter()
        .find_map(|l| dictionary(l).get(key))
        .map(String::as_str)
        .unwrap_or(key)
}

pub fn tr(msg: Msg) -> &'static str {
    t(msg.key())
}

/// Like [`tr`], with the `{detail}` placeholder filled in.
pub fn tr_with(msg: Msg, detail: impl std::fmt::Display) -> String {
    tr(msg).replace("{detail}", &detail.to_string())
}

const COPYRIGHT: &str = "Copyright 2026 Raphael Kirchner";

/// Shortcuts are handled by the viewer, so plain digits never intercept editor input.
/// Show the same shortcuts in both the menu bar and the fullscreen context menu.
pub fn zoom_menu<R: Runtime>(app: &AppHandle<R>, enabled: bool) -> tauri::Result<Submenu<R>> {
    let zoom = Submenu::with_id(app, "viewer-zoom", t("menu.viewerZoom"), enabled)?;
    for (action, label, key) in [
        ("in", "menu.zoomIn", "+"),
        ("out", "menu.zoomOut", "−"),
        ("actual", "menu.actualSize", "1"),
        ("fit", "menu.fit", "0"),
    ] {
        let title = format!("{}    {key}", t(label));
        zoom.append(&MenuItem::with_id(
            app,
            format!("zoom-{action}"),
            title,
            true,
            None::<&str>,
        )?)?;
    }
    Ok(zoom)
}

/// Context menu of an image in the overview. The frontend handles the shortcuts.
pub fn image_menu<R: Runtime>(app: &AppHandle<R>, marked: bool) -> tauri::Result<Menu<R>> {
    let menu = Menu::new(app)?;
    let trash_key = if cfg!(target_os = "macos") {
        "⌘⌫"
    } else {
        t("key.delete")
    };
    let mark = if marked {
        "menu.imageUnmark"
    } else {
        "menu.imageMark"
    };
    for (action, label, key) in [
        ("open", "menu.imageOpen", t("key.enter")),
        ("mark", mark, "M"),
        ("rename", "menu.imageRename", "F2"),
        ("trash", "menu.imageTrash", trash_key),
    ] {
        let title = format!("{}    {key}", t(label));
        menu.append(&MenuItem::with_id(
            app,
            format!("image-{action}"),
            title,
            true,
            None::<&str>,
        )?)?;
    }
    Ok(menu)
}

/// Localized desktop menu with viewer-only zoom controls.
pub fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let pkg = app.package_info();
    let name = pkg.name.clone();
    let named = |key: &'static str| t(key).replace("{app}", &name);
    let about_metadata = AboutMetadata {
        name: Some(name.clone()),
        version: Some(pkg.version.to_string()),
        // An empty string hides the build number (CFBundleVersion), which would repeat the version.
        short_version: Some(String::new()),
        copyright: Some(format!("{COPYRIGHT}\n{}", tr(Msg::AboutLicense))),
        // Set explicitly: outside an app bundle (dev runs) macOS would show a generic icon.
        icon: app.default_window_icon().cloned(),
        ..Default::default()
    };

    let window_menu = Submenu::with_id_and_items(
        app,
        WINDOW_SUBMENU_ID,
        tr(Msg::MenuWindow),
        true,
        &[
            &PredefinedMenuItem::minimize(app, Some(t("menu.minimize")))?,
            &PredefinedMenuItem::maximize(app, Some(t("menu.zoom")))?,
            #[cfg(target_os = "macos")]
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, Some(t("menu.closeWindow")))?,
        ],
    )?;

    let help_menu = Submenu::with_id_and_items(
        app,
        HELP_SUBMENU_ID,
        tr(Msg::MenuHelp),
        true,
        &[
            #[cfg(not(target_os = "macos"))]
            &PredefinedMenuItem::about(
                app,
                Some(&named("menu.about")),
                Some(about_metadata.clone()),
            )?,
        ],
    )?;

    Menu::with_items(
        app,
        &[
            #[cfg(target_os = "macos")]
            &Submenu::with_items(
                app,
                name.clone(),
                true,
                &[
                    &PredefinedMenuItem::about(
                        app,
                        Some(&named("menu.about")),
                        Some(about_metadata),
                    )?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::services(app, Some(t("menu.services")))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::hide(app, Some(&named("menu.hide")))?,
                    &PredefinedMenuItem::hide_others(app, Some(t("menu.hideOthers")))?,
                    &PredefinedMenuItem::show_all(app, Some(t("menu.showAll")))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::quit(app, Some(&named("menu.quit")))?,
                ],
            )?,
            #[cfg(not(any(
                target_os = "linux",
                target_os = "dragonfly",
                target_os = "freebsd",
                target_os = "netbsd",
                target_os = "openbsd"
            )))]
            &Submenu::with_items(
                app,
                tr(Msg::MenuFile),
                true,
                &[
                    &PredefinedMenuItem::close_window(app, Some(t("menu.closeWindow")))?,
                    #[cfg(not(target_os = "macos"))]
                    &PredefinedMenuItem::quit(app, Some(&named("menu.quit")))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                tr(Msg::MenuEdit),
                true,
                &[
                    &PredefinedMenuItem::undo(app, Some(t("menu.undo")))?,
                    &PredefinedMenuItem::redo(app, Some(t("menu.redo")))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::cut(app, Some(t("menu.cut")))?,
                    &PredefinedMenuItem::copy(app, Some(t("menu.copy")))?,
                    &PredefinedMenuItem::paste(app, Some(t("menu.paste")))?,
                    &PredefinedMenuItem::select_all(app, Some(t("menu.selectAll")))?,
                ],
            )?,
            #[cfg(target_os = "macos")]
            &Submenu::with_items(
                app,
                tr(Msg::MenuView),
                true,
                &[&PredefinedMenuItem::fullscreen(
                    app,
                    Some(t("menu.fullscreen")),
                )?],
            )?,
            &zoom_menu(app, false)?,
            &window_menu,
            &help_menu,
        ],
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn picks_first_supported_language() {
        assert_eq!(Lang::pick(["de-AT", "en-US"]), Lang::De);
        assert_eq!(Lang::pick(["pt-BR", "fr_FR", "de"]), Lang::Fr);
        assert_eq!(Lang::pick(["it"]), Lang::It);
        assert_eq!(Lang::pick(["ES-mx"]), Lang::Es);
        assert_eq!(Lang::pick(["de-Latn-CH"]), Lang::De);
    }

    #[test]
    fn falls_back_to_english() {
        assert_eq!(Lang::pick(["ja-JP", "pt"]), Lang::En);
        assert_eq!(Lang::pick(std::iter::empty::<&str>()), Lang::En);
        assert_eq!(Lang::pick(["C"]), Lang::En);
    }

    const ALL: [Lang; 5] = [Lang::En, Lang::De, Lang::Es, Lang::It, Lang::Fr];

    #[test]
    fn fills_detail() {
        let s = parse(Lang::En)[Msg::SaveFailed.key()].replace("{detail}", "disk full");
        assert_eq!(s, "Saving failed: disk full");
    }

    #[test]
    fn dictionaries_parse_and_have_the_same_keys() {
        let mut en: Vec<String> = parse(Lang::En).into_keys().collect();
        en.sort();
        assert!(en.len() > 50);
        for lang in ALL {
            let dict: Dictionary = serde_json::from_str(source(lang)).expect("valid JSON");
            let mut keys: Vec<String> = dict.into_keys().collect();
            keys.sort();
            assert_eq!(keys, en, "{lang:?} has other keys than en.json");
        }
    }

    #[test]
    fn backend_keys_exist() {
        use Msg::*;
        let en = parse(Lang::En);
        for msg in [
            FolderNotFound,
            NotAFolder,
            FolderUnreadable,
            ImageNotInFolder,
            NoFolderOpen,
            SaveFailed,
            TargetFolderMissing,
            HeicConvertFailed,
            HeicOpenUnsupported,
            HeicSaveFailed,
            HeicSaveUnsupported,
            NameInvalid,
            NameTaken,
            RenameFailed,
            TrashFailed,
            FolderNameInvalid,
            TransferFailed,
            UndoFailed,
            MenuFile,
            MenuEdit,
            MenuView,
            MenuWindow,
            MenuHelp,
            AboutLicense,
        ] {
            assert!(en.contains_key(msg.key()), "{msg:?}");
        }
    }
}

//! UI language: detected once from the system, used for backend messages and the native menu.
//! The frontend asks for the same language through the `ui_language` command, so webview and
//! backend always agree. English is the base language and the fallback.

// The menu and the HEIC messages are only used on macOS.
#![cfg_attr(not(target_os = "macos"), allow(dead_code))]

use std::sync::OnceLock;

use tauri::menu::{
    AboutMetadata, HELP_SUBMENU_ID, Menu, PredefinedMenuItem, Submenu, WINDOW_SUBMENU_ID,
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

/// Messages the backend shows to the user. `{e}` is replaced with a detail by `tr_with`.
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
    // Menu
    MenuFile,
    MenuEdit,
    MenuView,
    MenuWindow,
    MenuHelp,
    AboutLicense,
}

pub fn tr(msg: Msg) -> &'static str {
    text(lang(), msg)
}

pub fn tr_with(msg: Msg, detail: impl std::fmt::Display) -> String {
    tr(msg).replace("{e}", &detail.to_string())
}

fn text(lang: Lang, msg: Msg) -> &'static str {
    use Msg::*;
    match lang {
        Lang::En => match msg {
            FolderNotFound => "Folder not found: {e}",
            NotAFolder => "This is not a folder.",
            FolderUnreadable => "The folder could not be read: {e}",
            ImageNotInFolder => "The image is not in the opened folder.",
            NoFolderOpen => "No folder is open.",
            SaveFailed => "Saving failed: {e}",
            TargetFolderMissing => "The target folder is missing.",
            HeicConvertFailed => "sips could not convert the HEIC image.",
            HeicOpenUnsupported => "HEIC is not supported on this platform yet.",
            HeicSaveFailed => "sips could not save the image as HEIC.",
            HeicSaveUnsupported => "HEIC cannot be saved on this platform yet.",
            MenuFile => "File",
            MenuEdit => "Edit",
            MenuView => "View",
            MenuWindow => "Window",
            MenuHelp => "Help",
            AboutLicense => "Code: Apache-2.0, icon: all rights reserved",
        },
        Lang::De => match msg {
            FolderNotFound => "Ordner nicht gefunden: {e}",
            NotAFolder => "Das ist kein Ordner.",
            FolderUnreadable => "Der Ordner konnte nicht gelesen werden: {e}",
            ImageNotInFolder => "Das Bild liegt nicht im geöffneten Ordner.",
            NoFolderOpen => "Kein Ordner geöffnet.",
            SaveFailed => "Speichern fehlgeschlagen: {e}",
            TargetFolderMissing => "Der Zielordner fehlt.",
            HeicConvertFailed => "sips konnte das HEIC-Bild nicht umwandeln.",
            HeicOpenUnsupported => "HEIC wird auf dieser Plattform noch nicht unterstützt.",
            HeicSaveFailed => "sips konnte das Bild nicht als HEIC speichern.",
            HeicSaveUnsupported => "HEIC kann auf dieser Plattform noch nicht gespeichert werden.",
            MenuFile => "Ablage",
            MenuEdit => "Bearbeiten",
            MenuView => "Darstellung",
            MenuWindow => "Fenster",
            MenuHelp => "Hilfe",
            AboutLicense => "Code: Apache-2.0, Icon: alle Rechte vorbehalten",
        },
        Lang::Es => match msg {
            FolderNotFound => "No se encontró la carpeta: {e}",
            NotAFolder => "Esto no es una carpeta.",
            FolderUnreadable => "No se pudo leer la carpeta: {e}",
            ImageNotInFolder => "La imagen no está en la carpeta abierta.",
            NoFolderOpen => "No hay ninguna carpeta abierta.",
            SaveFailed => "No se pudo guardar: {e}",
            TargetFolderMissing => "Falta la carpeta de destino.",
            HeicConvertFailed => "sips no pudo convertir la imagen HEIC.",
            HeicOpenUnsupported => "HEIC todavía no es compatible en esta plataforma.",
            HeicSaveFailed => "sips no pudo guardar la imagen como HEIC.",
            HeicSaveUnsupported => "Todavía no se puede guardar en HEIC en esta plataforma.",
            MenuFile => "Archivo",
            MenuEdit => "Edición",
            MenuView => "Visualización",
            MenuWindow => "Ventana",
            MenuHelp => "Ayuda",
            AboutLicense => "Código: Apache-2.0, icono: todos los derechos reservados",
        },
        Lang::It => match msg {
            FolderNotFound => "Cartella non trovata: {e}",
            NotAFolder => "Questa non è una cartella.",
            FolderUnreadable => "Impossibile leggere la cartella: {e}",
            ImageNotInFolder => "L'immagine non si trova nella cartella aperta.",
            NoFolderOpen => "Nessuna cartella aperta.",
            SaveFailed => "Salvataggio non riuscito: {e}",
            TargetFolderMissing => "La cartella di destinazione non esiste.",
            HeicConvertFailed => "sips non è riuscito a convertire l'immagine HEIC.",
            HeicOpenUnsupported => "HEIC non è ancora supportato su questa piattaforma.",
            HeicSaveFailed => "sips non è riuscito a salvare l'immagine in HEIC.",
            HeicSaveUnsupported => "Su questa piattaforma non è ancora possibile salvare in HEIC.",
            MenuFile => "File",
            MenuEdit => "Modifica",
            MenuView => "Vista",
            MenuWindow => "Finestra",
            MenuHelp => "Aiuto",
            AboutLicense => "Codice: Apache-2.0, icona: tutti i diritti riservati",
        },
        Lang::Fr => match msg {
            FolderNotFound => "Dossier introuvable : {e}",
            NotAFolder => "Ce n'est pas un dossier.",
            FolderUnreadable => "Impossible de lire le dossier : {e}",
            ImageNotInFolder => "L'image ne se trouve pas dans le dossier ouvert.",
            NoFolderOpen => "Aucun dossier n'est ouvert.",
            SaveFailed => "Échec de l'enregistrement : {e}",
            TargetFolderMissing => "Le dossier de destination est introuvable.",
            HeicConvertFailed => "sips n'a pas pu convertir l'image HEIC.",
            HeicOpenUnsupported => {
                "Le format HEIC n'est pas encore pris en charge sur cette plateforme."
            }
            HeicSaveFailed => "sips n'a pas pu enregistrer l'image au format HEIC.",
            HeicSaveUnsupported => {
                "Le format HEIC ne peut pas encore être enregistré sur cette plateforme."
            }
            MenuFile => "Fichier",
            MenuEdit => "Édition",
            MenuView => "Présentation",
            MenuWindow => "Fenêtre",
            MenuHelp => "Aide",
            AboutLicense => "Code : Apache-2.0, icône : tous droits réservés",
        },
    }
}

/// Texts of the predefined menu items, in the order of `MenuItems`.
struct MenuItems {
    about: &'static str,
    services: &'static str,
    hide: &'static str,
    hide_others: &'static str,
    show_all: &'static str,
    quit: &'static str,
    close_window: &'static str,
    undo: &'static str,
    redo: &'static str,
    cut: &'static str,
    copy: &'static str,
    paste: &'static str,
    select_all: &'static str,
    fullscreen: &'static str,
    minimize: &'static str,
    zoom: &'static str,
}

/// `{app}` is replaced with the app name.
fn menu_items(lang: Lang) -> MenuItems {
    match lang {
        Lang::En => MenuItems {
            about: "About {app}",
            services: "Services",
            hide: "Hide {app}",
            hide_others: "Hide Others",
            show_all: "Show All",
            quit: "Quit {app}",
            close_window: "Close Window",
            undo: "Undo",
            redo: "Redo",
            cut: "Cut",
            copy: "Copy",
            paste: "Paste",
            select_all: "Select All",
            fullscreen: "Enter Full Screen",
            minimize: "Minimize",
            zoom: "Zoom",
        },
        Lang::De => MenuItems {
            about: "Über {app}",
            services: "Dienste",
            hide: "{app} ausblenden",
            hide_others: "Andere ausblenden",
            show_all: "Alle einblenden",
            quit: "{app} beenden",
            close_window: "Fenster schließen",
            undo: "Widerrufen",
            redo: "Wiederholen",
            cut: "Ausschneiden",
            copy: "Kopieren",
            paste: "Einsetzen",
            select_all: "Alles auswählen",
            fullscreen: "Vollbildmodus aktivieren",
            minimize: "Im Dock ablegen",
            zoom: "Zoomen",
        },
        Lang::Es => MenuItems {
            about: "Acerca de {app}",
            services: "Servicios",
            hide: "Ocultar {app}",
            hide_others: "Ocultar otros",
            show_all: "Mostrar todo",
            quit: "Salir de {app}",
            close_window: "Cerrar ventana",
            undo: "Deshacer",
            redo: "Rehacer",
            cut: "Cortar",
            copy: "Copiar",
            paste: "Pegar",
            select_all: "Seleccionar todo",
            fullscreen: "Pantalla completa",
            minimize: "Minimizar",
            zoom: "Zoom",
        },
        Lang::It => MenuItems {
            about: "Informazioni su {app}",
            services: "Servizi",
            hide: "Nascondi {app}",
            hide_others: "Nascondi altre",
            show_all: "Mostra tutte",
            quit: "Esci da {app}",
            close_window: "Chiudi finestra",
            undo: "Annulla",
            redo: "Ripristina",
            cut: "Taglia",
            copy: "Copia",
            paste: "Incolla",
            select_all: "Seleziona tutto",
            fullscreen: "Attiva modalità a tutto schermo",
            minimize: "Contrai",
            zoom: "Ridimensiona",
        },
        Lang::Fr => MenuItems {
            about: "À propos de {app}",
            services: "Services",
            hide: "Masquer {app}",
            hide_others: "Masquer les autres",
            show_all: "Tout afficher",
            quit: "Quitter {app}",
            close_window: "Fermer la fenêtre",
            undo: "Annuler",
            redo: "Rétablir",
            cut: "Couper",
            copy: "Copier",
            paste: "Coller",
            select_all: "Tout sélectionner",
            fullscreen: "Passer en mode plein écran",
            minimize: "Placer dans le Dock",
            zoom: "Réduire/agrandir",
        },
    }
}

const COPYRIGHT: &str = "Copyright 2026 Raphael Kirchner";

/// Localized version of `tauri::menu::Menu::default` (same structure and items).
pub fn menu<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Menu<R>> {
    let pkg = app.package_info();
    let name = pkg.name.clone();
    let m = menu_items(lang());
    let named = |s: &str| s.replace("{app}", &name);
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
            &PredefinedMenuItem::minimize(app, Some(m.minimize))?,
            &PredefinedMenuItem::maximize(app, Some(m.zoom))?,
            #[cfg(target_os = "macos")]
            &PredefinedMenuItem::separator(app)?,
            &PredefinedMenuItem::close_window(app, Some(m.close_window))?,
        ],
    )?;

    let help_menu = Submenu::with_id_and_items(
        app,
        HELP_SUBMENU_ID,
        tr(Msg::MenuHelp),
        true,
        &[
            #[cfg(not(target_os = "macos"))]
            &PredefinedMenuItem::about(app, Some(&named(m.about)), Some(about_metadata.clone()))?,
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
                    &PredefinedMenuItem::about(app, Some(&named(m.about)), Some(about_metadata))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::services(app, Some(m.services))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::hide(app, Some(&named(m.hide)))?,
                    &PredefinedMenuItem::hide_others(app, Some(m.hide_others))?,
                    &PredefinedMenuItem::show_all(app, Some(m.show_all))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::quit(app, Some(&named(m.quit)))?,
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
                    &PredefinedMenuItem::close_window(app, Some(m.close_window))?,
                    #[cfg(not(target_os = "macos"))]
                    &PredefinedMenuItem::quit(app, Some(&named(m.quit)))?,
                ],
            )?,
            &Submenu::with_items(
                app,
                tr(Msg::MenuEdit),
                true,
                &[
                    &PredefinedMenuItem::undo(app, Some(m.undo))?,
                    &PredefinedMenuItem::redo(app, Some(m.redo))?,
                    &PredefinedMenuItem::separator(app)?,
                    &PredefinedMenuItem::cut(app, Some(m.cut))?,
                    &PredefinedMenuItem::copy(app, Some(m.copy))?,
                    &PredefinedMenuItem::paste(app, Some(m.paste))?,
                    &PredefinedMenuItem::select_all(app, Some(m.select_all))?,
                ],
            )?,
            #[cfg(target_os = "macos")]
            &Submenu::with_items(
                app,
                tr(Msg::MenuView),
                true,
                &[&PredefinedMenuItem::fullscreen(app, Some(m.fullscreen))?],
            )?,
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

    #[test]
    fn fills_detail() {
        let s = text(Lang::En, Msg::SaveFailed).replace("{e}", "disk full");
        assert_eq!(s, "Saving failed: disk full");
    }
}

//! Minimal macOS menus retain native editing and window shortcuts, without unused actions.
use tauri::{
    AppHandle,
    menu::{AboutMetadata, MenuBuilder, SubmenuBuilder},
};

/// Every visible menu text. The “Phémios” application title is a name and is never translated.
struct Labels {
    about: &'static str,
    services: &'static str,
    hide: &'static str,
    hide_others: &'static str,
    show_all: &'static str,
    quit: &'static str,
    edit: &'static str,
    undo: &'static str,
    redo: &'static str,
    cut: &'static str,
    copy: &'static str,
    paste: &'static str,
    select_all: &'static str,
    window: &'static str,
    minimize: &'static str,
    maximize: &'static str,
    fullscreen: &'static str,
    close_window: &'static str,
}

static ENGLISH: Labels = Labels {
    about: "About Phémios",
    services: "Services",
    hide: "Hide Phémios",
    hide_others: "Hide Others",
    show_all: "Show All",
    quit: "Quit Phémios",
    edit: "Edit",
    undo: "Undo",
    redo: "Redo",
    cut: "Cut",
    copy: "Copy",
    paste: "Paste",
    select_all: "Select All",
    window: "Window",
    minimize: "Minimize",
    maximize: "Zoom",
    fullscreen: "Toggle Full Screen",
    close_window: "Close Window",
};

static FRENCH: Labels = Labels {
    about: "À propos de Phémios",
    services: "Services",
    hide: "Masquer Phémios",
    hide_others: "Masquer les autres",
    show_all: "Tout afficher",
    quit: "Quitter Phémios",
    edit: "Édition",
    undo: "Annuler",
    redo: "Rétablir",
    cut: "Couper",
    copy: "Copier",
    paste: "Coller",
    select_all: "Tout sélectionner",
    window: "Fenêtre",
    minimize: "Placer dans le Dock",
    maximize: "Réduire/agrandir",
    fullscreen: "Activer/désactiver le plein écran",
    close_window: "Fermer la fenêtre",
};

fn labels(french: bool) -> &'static Labels {
    if french { &FRENCH } else { &ENGLISH }
}

/// The interface sends its own language as soon as it has restored its preferences.
pub(crate) fn install(app: &tauri::App) -> tauri::Result<()> {
    apply(app.handle(), false)
}

/// Replace the menu bar's texts; it must run on the main thread.
pub(crate) fn apply(handle: &AppHandle, french: bool) -> tauri::Result<()> {
    let text = labels(french);
    let application = SubmenuBuilder::new(handle, "Phémios")
        .about_with_text(
            text.about,
            Some(AboutMetadata {
                name: Some("Phémios".into()),
                version: Some(env!("CARGO_PKG_VERSION").into()),
                ..Default::default()
            }),
        )
        .separator()
        .services_with_text(text.services)
        .separator()
        .hide_with_text(text.hide)
        .hide_others_with_text(text.hide_others)
        .show_all_with_text(text.show_all)
        .separator()
        .quit_with_text(text.quit)
        .build()?;
    let edit = SubmenuBuilder::new(handle, text.edit)
        .undo_with_text(text.undo)
        .redo_with_text(text.redo)
        .separator()
        .cut_with_text(text.cut)
        .copy_with_text(text.copy)
        .paste_with_text(text.paste)
        .select_all_with_text(text.select_all)
        .build()?;
    let window = SubmenuBuilder::new(handle, text.window)
        .minimize_with_text(text.minimize)
        .maximize_with_text(text.maximize)
        .fullscreen_with_text(text.fullscreen)
        .separator()
        .close_window_with_text(text.close_window)
        .build()?;
    handle.set_menu(
        MenuBuilder::new(handle)
            .items(&[&application, &edit, &window])
            .build()?,
    )?;
    Ok(())
}

#[cfg(test)]
#[path = "menu_tests.rs"]
mod tests;

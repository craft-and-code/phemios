//! Explicit native dialogs keep complete Aède documents outside the JavaScript bridge.
use crate::aede::{Aede, blocking, bridge, client};
use phemios_core::library_documents::{self, Kind, Store};
use serde_json::Value;
use std::{
    io::Read,
    path::Path,
    sync::{Arc, Mutex},
};
use tauri::{AppHandle, State};
use tauri_plugin_dialog::DialogExt;
#[derive(Default)]
pub(crate) struct Documents(pub(crate) Arc<Mutex<Store>>);
fn readable(path: &Path, kind: Kind) -> Result<String, String> {
    let metadata = std::fs::symlink_metadata(path).map_err(|_| "Document Aède illisible.")?;
    if !metadata.is_file()
        || metadata.file_type().is_symlink()
        || metadata.len() > library_documents::MAX_DOCUMENT as u64
    {
        return Err("Document Aède invalide ou trop volumineux (64 Mio maximum).".into());
    }
    #[cfg(unix)]
    if matches!(kind, Kind::Backup | Kind::Account) {
        use std::os::unix::fs::PermissionsExt;
        if metadata.permissions().mode() & 0o077 != 0 {
            return Err("Cette sauvegarde contient des données personnelles. Limitez ses permissions au propriétaire avant de l’ouvrir.".into());
        }
    }
    #[cfg(not(unix))]
    let _ = kind;
    let file = std::fs::File::open(path).map_err(|_| "Document Aède illisible.")?;
    if !file
        .metadata()
        .map_err(|_| "Document Aède illisible.")?
        .is_file()
    {
        return Err("Document Aède illisible.".into());
    }
    let mut text = String::new();
    file.take(library_documents::MAX_DOCUMENT as u64 + 1)
        .read_to_string(&mut text)
        .map_err(|_| "Document Aède illisible.")?;
    if text.len() > library_documents::MAX_DOCUMENT {
        return Err("Document Aède trop volumineux.".into());
    }
    Ok(text)
}
fn writable(path: &Path, kind: Kind) -> Result<(), String> {
    let name = path
        .file_name()
        .and_then(|n| n.to_str())
        .ok_or("Destination Aède invalide.")?;
    if [
        "catalog.json",
        "sources.json",
        "user.json",
        "accounts.json",
        "parental.json",
        "integrity.json",
        "conclusions.json",
        "writer.lock",
    ]
    .contains(&name.to_ascii_lowercase().as_str())
    {
        return Err("Cette destination est réservée aux données actives d’Aède.".into());
    }
    let expected = if matches!(kind, Kind::Albums | Kind::Tracks) {
        "csv"
    } else if kind == Kind::Backup {
        "aede"
    } else {
        "json"
    };
    if !path
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case(expected))
    {
        return Err("Extension du document Aède invalide.".into());
    }
    if let Ok(metadata) = std::fs::symlink_metadata(path)
        && (!metadata.is_file() || metadata.file_type().is_symlink())
    {
        return Err("Destination Aède invalide.".into());
    }
    Ok(())
}
#[tauri::command]
pub(crate) async fn library_document_export(
    version: u32,
    app: AppHandle,
    source: String,
    session: String,
    kind: String,
    state: State<'_, Aede>,
) -> Result<bool, String> {
    bridge(version)?;
    let origin = crate::aede::source(Some(&source))?;
    let kind = Kind::parse(&kind)?;
    let client = client(state.owner(origin))?;
    let held = state.owner(origin).session.clone();
    let generation = state.owner(origin).generation.clone();
    blocking(move || {
        let current = || {
            crate::sessions::scoped_dispatch(&held, &generation, Some(&session), &client, || Ok(()))
        };
        current()?;
        if kind == Kind::Backup {
            return Err("La sauvegarde globale est réservée à l’opérateur technique. Utilisez la sauvegarde de votre compte.".into());
        }
        if kind != Kind::Account && client.account()["account"]["role"] != "admin" {
            return Err("Droits administrateur nécessaires.".into());
        }
        let extension = if kind == Kind::Backup {
            "aede"
        } else if matches!(kind, Kind::Albums | Kind::Tracks) {
            "csv"
        } else {
            "json"
        };
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Aède", &[extension])
            .set_file_name(kind.filename())
            .blocking_save_file()
        else {
            return Ok(false);
        };
        current()?;
        let path = file.into_path().map_err(|_| "Destination Aède invalide.")?;
        writable(&path, kind)?;
        let document = library_documents::export(&client, kind, current)?;
        crate::sessions::with_current(&held, &generation, &session, &client, || {
            writable(&path, kind)?;
            crate::exports::write_document(&path, &document)
        })?;
        Ok(true)
    })
    .await
}
#[tauri::command]
pub(crate) async fn library_document_preview(
    version: u32,
    app: AppHandle,
    source: String,
    session: String,
    kind: String,
    state: State<'_, Aede>,
    documents: State<'_, Documents>,
) -> Result<Option<Value>, String> {
    bridge(version)?;
    let origin = crate::aede::source(Some(&source))?;
    let kind = Kind::parse(&kind)?;
    let client = client(state.owner(origin))?;
    let held = state.owner(origin).session.clone();
    let generation = state.owner(origin).generation.clone();
    let documents = documents.0.clone();
    blocking(move || {
        let current = || {
            crate::sessions::scoped_dispatch(&held, &generation, Some(&session), &client, || Ok(()))
        };
        current()?;
        if kind == Kind::Backup {
            return Err("La sauvegarde globale est réservée à l’opérateur technique. Utilisez la sauvegarde de votre compte.".into());
        }
        if kind != Kind::Account && client.account()["account"]["role"] != "admin" {
            return Err("Droits administrateur nécessaires.".into());
        }
        documents
            .try_lock()
            .map_err(|_| "Un document Aède est déjà en cours de traitement.")?
            .clear();
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("Aède JSON", &["aede", "json"])
            .blocking_pick_file()
        else {
            return Ok(None);
        };
        current()?;
        let path = file.into_path().map_err(|_| "Document Aède illisible.")?;
        let document = readable(&path, kind)?;
        current()?;
        let answer = documents
            .try_lock()
            .map_err(|_| "Un document Aède est déjà en cours de traitement.")?
            .stage(&client, origin, &session, kind, document, current)?;
        Ok(Some(answer))
    })
    .await
}
#[tauri::command]
pub(crate) async fn library_document_apply(
    version: u32,
    source: String,
    session: String,
    ticket: u64,
    state: State<'_, Aede>,
    documents: State<'_, Documents>,
) -> Result<Value, String> {
    bridge(version)?;
    let origin = crate::aede::source(Some(&source))?;
    let client = client(state.owner(origin))?;
    let held = state.owner(origin).session.clone();
    let generation = state.owner(origin).generation.clone();
    let documents = documents.0.clone();
    blocking(move || {
        let current = || {
            crate::sessions::scoped_dispatch(&held, &generation, Some(&session), &client, || Ok(()))
        };
        current()?;
        let mut documents = documents
            .try_lock()
            .map_err(|_| "Un document Aède est déjà en cours de traitement.")?;
        documents.apply(&client, origin, &session, ticket, current)
    })
    .await
}

#[tauri::command]
pub(crate) async fn library_document_cancel(
    version: u32,
    source: String,
    session: String,
    ticket: u64,
    documents: State<'_, Documents>,
) -> Result<(), String> {
    bridge(version)?;
    let source = crate::aede::source(Some(&source))?;
    let documents = documents.0.clone();
    blocking(move || {
        documents
            .lock()
            .map_err(|_| "Document Aède indisponible.")?
            .cancel(source, &session, ticket);
        Ok(())
    })
    .await
}

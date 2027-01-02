//! Native-only handoff of engine-selected files inside configured local roots.
use std::{
    fs,
    path::{Path, PathBuf},
};
/// Revalidate an engine response against local configuration, refusing child links.
/// Metadata admission does not promise descriptor-relative race-proof confinement.
pub fn admit(roots: &[PathBuf], root: &Path, path: &Path) -> Result<PathBuf, String> {
    if !path.is_absolute() || !root.is_absolute() {
        return Err("Emplacement local invalide.".into());
    }
    let canonical = root
        .canonicalize()
        .map_err(|_| "Dossier local indisponible.")?;
    if canonical != root
        || !roots
            .iter()
            .any(|p| p.canonicalize().ok().as_deref() == Some(root))
    {
        return Err("Le dossier ne fait plus partie de la bibliothèque locale.".into());
    }
    let relative = path
        .strip_prefix(root)
        .map_err(|_| "Le fichier est hors de la bibliothèque locale.")?;
    let mut current = root.to_path_buf();
    for piece in relative.components() {
        if !matches!(piece, std::path::Component::Normal(_)) {
            return Err("Emplacement local invalide.".into());
        }
        current.push(piece);
        if fs::symlink_metadata(&current)
            .map_err(|_| "Fichier local indisponible.")?
            .file_type()
            .is_symlink()
        {
            return Err("Les liens symboliques ne peuvent pas être ouverts ici.".into());
        }
    }
    if current
        .canonicalize()
        .map_err(|_| "Fichier local indisponible.")?
        != path
    {
        return Err("Le fichier local a changé.".into());
    }
    Ok(current)
}
/// Resolve an opaque selector on the owned local engine, recheck configuration,
/// and hand off only the admitted target. No IPC-supplied path is accepted.
pub fn request(
    client: &crate::network::Client,
    id: &str,
    reveal: bool,
    file_only: bool,
    roots: impl Fn() -> Result<Vec<PathBuf>, String>,
    current: impl Fn() -> Result<(), String>,
) -> Result<(), String> {
    current()?;
    if !matches!(
        client.account()["account"]["role"].as_str(),
        Some("admin" | "user")
    ) {
        return Err("Ce compte ne permet pas les actions système sur les fichiers.".into());
    }
    let configured = roots()?;
    let value = client.request_admitted(
        "GET",
        "/api/me/v1/folders",
        &[("id", id), ("resolve", "true")],
        None,
        &current,
    )?;
    if value["id"].as_str() != Some(id) {
        return Err("Sélecteur de fichier remplacé.".into());
    }
    let path = value["path"].as_str().ok_or("Fichier local invalide.")?;
    let root = value["root"].as_str().ok_or("Dossier local invalide.")?;
    let path = admit(&configured, Path::new(root), Path::new(path))?;
    current()?;
    if configured != roots()? {
        return Err("Les dossiers locaux ont changé.".into());
    }
    handoff_target(&path, reveal, file_only)
}
/// Use fixed OS helpers with a validated literal path, never a webview command or URL.
pub fn handoff(path: &Path, reveal: bool) -> Result<(), String> {
    handoff_target(path, reveal, false)
}
fn handoff_target(path: &Path, reveal: bool, file_only: bool) -> Result<(), String> {
    crate::external_links::handoff(
        system_command(path, reveal, file_only)?,
        "Ouverture système impossible.",
    )
}
fn system_command(
    path: &Path,
    reveal: bool,
    file_only: bool,
) -> Result<std::process::Command, String> {
    let meta = fs::symlink_metadata(path).map_err(|_| "Fichier local indisponible.")?;
    if meta.file_type().is_symlink() || (file_only && !meta.is_file()) {
        return Err("Le fichier local a changé.".into());
    }
    if !reveal {
        let ext = path
            .extension()
            .and_then(|e| e.to_str())
            .unwrap_or("")
            .to_ascii_lowercase();
        if !meta.is_file()
            || !matches!(
                ext.as_str(),
                "pdf"
                    | "png"
                    | "jpg"
                    | "jpeg"
                    | "webp"
                    | "gif"
                    | "txt"
                    | "md"
                    | "lrc"
                    | "flac"
                    | "wav"
                    | "mp3"
                    | "m4a"
                    | "ogg"
                    | "opus"
                    | "aiff"
                    | "aif"
                    | "aac"
                    | "ape"
                    | "wv"
                    | "dsf"
                    | "dff"
            )
        {
            return Err(
                "L’ouverture externe de ce type de fichier n’est pas prise en charge.".into(),
            );
        }
    }
    #[cfg(target_os = "macos")]
    let command = {
        let mut c = std::process::Command::new("/usr/bin/open");
        if reveal && meta.is_file() {
            c.arg("-R");
        }
        c.arg("--").arg(path);
        c
    };
    #[cfg(target_os = "linux")]
    let command = {
        let mut c = std::process::Command::new("/usr/bin/xdg-open");
        c.arg(if reveal && meta.is_file() {
            path.parent().ok_or("Dossier parent indisponible.")?
        } else {
            path
        });
        c
    };
    #[cfg(target_os = "windows")]
    let command = {
        let system = std::env::var_os("SystemRoot").ok_or("Explorateur système indisponible.")?;
        let mut c = std::process::Command::new(PathBuf::from(system).join("explorer.exe"));
        if reveal && meta.is_file() {
            c.arg(format!("/select,{}", path.display()));
        } else {
            c.arg(path);
        }
        c
    };
    #[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
    return Err("Ouverture système indisponible.".into());
    #[cfg(any(target_os = "macos", target_os = "linux", target_os = "windows"))]
    Ok(command)
}
#[cfg(test)]
#[path = "library_files_tests.rs"]
mod tests;

use std::path::{Path, PathBuf};
/// Explicit native selection, never a URL supplied by a renderer.
#[derive(Clone, Copy)]
pub enum SourceKind {
    /// A mounted physical DVD volume.
    Disc,
    /// An explicitly selected ISO file.
    Iso,
    /// A VIDEO_TS directory or its parent.
    Folder,
}
/// Canonical local source; opening does not import or modify the DVD.
#[derive(Clone)]
pub struct Source {
    path: PathBuf,
    kind: SourceKind,
    /// A filename/volume label, without its enclosing filesystem path.
    pub name: String,
}
impl Source {
    /// Refuse wrong formats before creating any decoder or interrupting existing audio.
    pub fn open(path: &Path, kind: SourceKind) -> Result<Self, String> {
        let mut path = path.canonicalize().map_err(|_| "Source DVD introuvable.")?;
        match kind {
            SourceKind::Iso => {
                if !path.is_file()
                    || !path
                        .extension()
                        .is_some_and(|s| s.eq_ignore_ascii_case("iso"))
                {
                    return Err("Sélectionnez une image ISO de DVD vidéo.".into());
                }
            }
            SourceKind::Disc | SourceKind::Folder => {
                if !path.is_dir() {
                    return Err("Sélectionnez un dossier DVD vidéo.".into());
                }
                if !path.join("VIDEO_TS.IFO").is_file() && !path.join("video_ts.ifo").is_file() {
                    path = ["VIDEO_TS", "video_ts"]
                        .into_iter()
                        .map(|p| path.join(p))
                        .find(|p| {
                            p.join("VIDEO_TS.IFO").is_file() || p.join("video_ts.ifo").is_file()
                        })
                        .ok_or("Ce dossier ne contient pas de structure VIDEO_TS valide.")?;
                }
                path = path
                    .canonicalize()
                    .map_err(|_| "Dossier VIDEO_TS inaccessible.")?;
            }
        }
        let name_path = if path
            .file_name()
            .is_some_and(|s| s.eq_ignore_ascii_case("VIDEO_TS"))
        {
            path.parent().unwrap_or(&path)
        } else {
            &path
        };
        let name = name_path
            .file_name()
            .map(|s| s.to_string_lossy().chars().take(256).collect())
            .unwrap_or_else(|| "DVD vidéo".into());
        let source = Self { path, name, kind };
        source.location()?; // Refuse unsupported network URI forms before any audio handoff.
        Ok(source)
    }
    /// Retain the admission kind so a physical disc cannot be treated as a closable file.
    pub fn kind(&self) -> SourceKind {
        self.kind
    }
    /// Native-only selected path, for the private decoder process (never renderer IPC).
    pub fn path(&self) -> &Path {
        &self.path
    }
    pub(crate) fn location(&self) -> Result<std::ffi::CString, String> {
        let file = url::Url::from_file_path(&self.path).map_err(|_| "Chemin DVD invalide.")?;
        if file.host_str().is_some() {
            return Err("Les chemins réseau UNC ne sont pas pris en charge pour les DVD.".into());
        }
        let location = format!("dvdnav://{}", file.path());
        std::ffi::CString::new(location).map_err(|_| "Chemin DVD invalide.".into())
    }
}
#[cfg(test)]
#[path = "source_tests.rs"]
mod tests;

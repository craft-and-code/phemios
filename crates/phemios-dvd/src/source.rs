use crate::Disc;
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
    /// A decrypted BDMV directory or its parent.
    Bluray,
}
/// Canonical local source; opening does not import or modify the DVD.
#[derive(Clone)]
pub struct Source {
    path: PathBuf,
    kind: SourceKind,
    disc: Option<Disc>,
    /// A filename/volume label, without its enclosing filesystem path.
    pub name: String,
}
impl Source {
    /// Refuse wrong formats before creating any decoder or interrupting existing audio.
    pub fn open(path: &Path, kind: SourceKind) -> Result<Self, String> {
        let mut path = path
            .canonicalize()
            .map_err(|_| "Source vidéo introuvable.")?;
        match kind {
            SourceKind::Bluray => return Self::read_bluray(&path),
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
        let source = Self {
            path,
            name,
            kind,
            disc: None,
        };
        source.location()?; // Refuse unsupported network URI forms before any audio handoff.
        Ok(source)
    }
    #[cfg(feature = "bluray")]
    fn read_bluray(path: &Path) -> Result<Self, String> {
        if !path.is_dir() {
            return Err("Sélectionnez un dossier Blu-ray.".into());
        }
        let (folder, disc) = Disc::read(path)?;
        Self::described(&folder, disc)
    }
    #[cfg(not(feature = "bluray"))]
    fn read_bluray(_: &Path) -> Result<Self, String> {
        Err("Ce lecteur ne peut pas analyser un dossier Blu-ray.".into())
    }
    /// Admit a `BDMV` folder whose programmes the host has already read.
    pub fn described(folder: &Path, disc: Disc) -> Result<Self, String> {
        disc.validate()?;
        let path = folder
            .canonicalize()
            .map_err(|_| "Dossier Blu-ray inaccessible.")?;
        let named = if path
            .file_name()
            .is_some_and(|name| name.eq_ignore_ascii_case("BDMV"))
        {
            path.parent().unwrap_or(&path)
        } else {
            &path
        };
        let name = named.file_name().map_or_else(
            || "Blu-ray".into(),
            |name| name.to_string_lossy().chars().take(256).collect(),
        );
        let source = Self {
            path,
            name,
            kind: SourceKind::Bluray,
            disc: Some(disc),
        };
        source.location()?;
        Ok(source)
    }
    /// Programmes of a Blu-ray; absent for a DVD, whose own menus list them.
    pub fn disc(&self) -> Option<&Disc> {
        self.disc.as_ref()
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
        let scheme = if self.disc.is_some() {
            "file"
        } else {
            "dvdnav"
        };
        locate(&self.path, scheme)
    }
    pub(crate) fn clip(&self, programme: usize, clip: usize) -> Result<std::ffi::CString, String> {
        let clip = self
            .disc
            .as_ref()
            .and_then(|disc| disc.programmes.get(programme)?.clips.get(clip))
            .ok_or("Programme Blu-ray absent.")?;
        locate(&clip.path(&self.path), "file")
    }
}
fn locate(path: &Path, scheme: &str) -> Result<std::ffi::CString, String> {
    let file = url::Url::from_file_path(path).map_err(|_| "Chemin vidéo invalide.")?;
    if file.host_str().is_some() {
        return Err("Les chemins réseau UNC ne sont pas pris en charge.".into());
    }
    let location = format!("{scheme}://{}", file.path());
    std::ffi::CString::new(location).map_err(|_| "Chemin vidéo invalide.".into())
}
#[cfg(test)]
#[path = "source_tests.rs"]
mod tests;

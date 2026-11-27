//! Disposable public library/artwork cache; never stores credentials or annotations.
use serde_json::Value;
use std::fs::{self, OpenOptions};
use std::hash::{Hash, Hasher};
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
#[path = "cache_images.rs"]
mod images;
pub use images::ImageCacheUsage;
pub(crate) const MAX_LEGACY_CATALOG: u64 = 100 * 1024 * 1024;
// Indexed sources retain album and artist metadata without a full track list.
pub(crate) const MAX_INDEXED_CATALOG: u64 = 192 * 1024 * 1024;
fn catalog_limit(snapshot: &Value) -> u64 {
    if snapshot["tracksOnDemand"] == true {
        MAX_INDEXED_CATALOG
    } else {
        MAX_LEGACY_CATALOG
    }
}
pub(crate) const MAX_BOOKLET: u64 = 64 * 1024 * 1024;
const MAX_IMAGE: u64 = 32 * 1024 * 1024;
#[derive(Clone, Copy)]
enum ImageKey {
    ManagedLocal,
    Shared,
    Account,
}

/// Application-owned paths. No path supplied by the webview is accepted.
#[derive(Clone)]
pub struct Cache {
    root: PathBuf,
    managed_local: bool,
    // Catalog migration is a read/write transaction; image IO never takes this lock.
    catalog_io: Arc<Mutex<()>>,
    revision: Arc<AtomicU64>,
    images: Arc<images::Images>,
}
impl Cache {
    /// Construct an isolated cache location without modifying existing files.
    pub fn new(root: PathBuf) -> Self {
        Self::with_images(root.clone(), Arc::new(images::Images::new(root)), false)
    }
    /// Use the embedded library's cache under the same device-wide image budget.
    pub fn local(&self) -> Self {
        Self::with_images(self.root.join("local"), self.images.clone(), true)
    }
    fn with_images(root: PathBuf, images: Arc<images::Images>, managed_local: bool) -> Self {
        Self {
            root,
            managed_local,
            catalog_io: Arc::default(),
            revision: Arc::default(),
            images,
        }
    }
    /// Read image usage and enforce the current device quota, including existing images.
    pub fn image_usage(&self) -> Result<ImageCacheUsage, String> {
        self.images.usage(None, false)
    }
    /// Persist a whole-MiB device quota and evict older images to fit.
    pub fn set_image_limit(&self, mib: u32) -> Result<ImageCacheUsage, String> {
        self.images.usage(Some(mib), false)
    }
    /// Remove cached local and server images while keeping catalogue and personal files.
    pub fn clear_images(&self) -> Result<ImageCacheUsage, String> {
        self.images.usage(None, true)
    }
    /// Remove only this artist's current and legacy visual keys from this catalogue source.
    pub fn clear_artist_images(
        &self,
        snapshot: &Value,
        reference: &str,
    ) -> Result<ImageCacheUsage, String> {
        if !reference.starts_with("artist:") || reference.len() <= 7 || reference.len() > 4096 {
            return Err("Référence d’artiste invalide.".into());
        }
        let paths = ["portrait", "banner", "background", "logo"]
            .into_iter()
            .flat_map(|kind| {
                [
                    self.image_key(snapshot),
                    ImageKey::Shared,
                    ImageKey::Account,
                ]
                .map(|key| self.image_path(snapshot, reference, kind, key))
            })
            .collect::<Vec<_>>();
        self.images.remove(&paths)
    }
    /// Capture before starting an image download so a clear retires its publication.
    pub fn image_revision(&self) -> Result<u64, String> {
        self.images.revision()
    }
    /// Retire disk reads captured before an explicit cache removal.
    pub fn revision(&self) -> u64 {
        self.revision.load(Ordering::Acquire)
    }
    /// Publish a freshly authenticated PDF to a source/account-scoped cache and hand it to the OS.
    /// Clearing this cache while the download runs retires the operation; no path comes from IPC.
    pub fn open_booklet(
        &self,
        owner: &Value,
        reference: &str,
        id: &str,
        bytes: &[u8],
        revision: u64,
    ) -> Result<(), String> {
        let _transaction = self
            .catalog_io
            .lock()
            .map_err(|_| "Cache du catalogue indisponible.")?;
        let path = self.publish_booklet(owner, reference, id, bytes, revision)?;
        crate::external_links::open_pdf(&path)
    }
    fn publish_booklet(
        &self,
        owner: &Value,
        reference: &str,
        id: &str,
        bytes: &[u8],
        revision: u64,
    ) -> Result<PathBuf, String> {
        booklet_identity(reference, id)?;
        booklet_pdf(bytes)?;
        if revision != self.revision() {
            return Err("Cache remplacé ou supprimé.".into());
        }
        for folder in [&self.root, &self.root.join("booklets")] {
            match fs::symlink_metadata(folder) {
                Ok(meta) if meta.is_dir() && !meta.file_type().is_symlink() => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                _ => return Err("Emplacement du cache invalide.".into()),
            }
        }
        let mut hash = std::collections::hash_map::DefaultHasher::new();
        owner.to_string().hash(&mut hash);
        reference.hash(&mut hash);
        id.hash(&mut hash);
        bytes.hash(&mut hash);
        let path = self
            .root
            .join("booklets")
            .join(format!("Digital Booklet-{:016x}.pdf", hash.finish()));
        if read(&path, MAX_BOOKLET)?.as_deref() != Some(bytes) {
            write_atomic(&path, bytes)?;
        }
        Ok(path)
    }
    /// Remove this source's disposable catalogue, artwork and booklets, never personal stores.
    pub fn clear(&self) -> Result<(), String> {
        let _transaction = self
            .catalog_io
            .lock()
            .map_err(|_| "Cache du catalogue indisponible.")?;
        self.revision.fetch_add(1, Ordering::AcqRel);
        for (path, directory) in [
            (self.root.clone(), true),
            (self.root.join("artwork"), true),
            (self.root.join("booklets"), true),
            (self.root.join("catalog.json"), false),
        ] {
            match fs::symlink_metadata(&path) {
                Ok(meta)
                    if meta.file_type().is_symlink()
                        || (directory && !meta.is_dir())
                        || (!directory && !meta.is_file()) =>
                {
                    return Err("Emplacement du cache invalide.".into());
                }
                Ok(_) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(_) => return Err("Cache inaccessible.".into()),
            }
        }
        self.images.clear_source(&self.root.join("artwork"))?;
        for (path, directory) in [
            (self.root.join("booklets"), true),
            (self.root.join("catalog.json"), false),
        ] {
            let result = if directory {
                fs::remove_dir_all(path)
            } else {
                fs::remove_file(path)
            };
            match result {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(_) => return Err("Suppression du cache impossible.".into()),
            }
        }
        Ok(())
    }
    /// A missing cache is distinct from an unreadable or incompatible cache.
    /// Old public caches lose private policy metadata atomically; supervised projections remain process-only.
    pub fn load(&self) -> Result<Option<Value>, String> {
        let _transaction = self
            .catalog_io
            .lock()
            .map_err(|_| "Cache du catalogue indisponible.")?;
        let path = self.root.join("catalog.json");
        let Some(bytes) = read(&path, MAX_INDEXED_CATALOG)? else {
            return Ok(None);
        };
        let mut snapshot: Value = serde_json::from_slice(&bytes).map_err(|_| {
            "Le cache du catalogue est illisible. Relancez explicitement une synchronisation."
                .to_string()
        })?;
        validate(&snapshot)?;
        if bytes.len() as u64 > catalog_limit(&snapshot) {
            return Err("Catalogue trop grand pour ce cache.".into());
        }
        if snapshot["parentalEnabled"] == true {
            return Err(
                "Un catalogue supervisé ne peut pas être lu depuis le cache public.".into(),
            );
        }
        if strip_parental_metadata(&mut snapshot) {
            let bytes = serde_json::to_vec(&snapshot)
                .map_err(|_| "Catalogue impossible à enregistrer.".to_string())?;
            write_atomic(&path, &bytes)?;
        }
        Ok(Some(snapshot))
    }
    /// Atomically publish a complete library snapshot after explicit synchronization.
    pub fn save(&self, mut snapshot: Value) -> Result<Value, String> {
        let _transaction = self
            .catalog_io
            .lock()
            .map_err(|_| "Cache du catalogue indisponible.")?;
        validate(&snapshot)?;
        if snapshot["parentalEnabled"] == true {
            return Err("Un catalogue supervisé ne peut pas remplacer le cache public.".into());
        }
        strip_parental_metadata(&mut snapshot);
        snapshot["cachedAt"] = Value::from(
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_err(|_| "Horloge système invalide.")?
                .as_millis()
                .to_string(),
        );
        let bytes = serde_json::to_vec(&snapshot)
            .map_err(|_| "Catalogue impossible à enregistrer.".to_string())?;
        if bytes.len() as u64 > catalog_limit(&snapshot) {
            return Err("Catalogue trop grand pour ce cache.".into());
        }
        write_atomic(&self.root.join("catalog.json"), &bytes)?;
        Ok(snapshot)
    }
    /// Read already synchronized art; missing art may then be requested explicitly.
    pub fn image(
        &self,
        snapshot: &Value,
        reference: &str,
        kind: &str,
    ) -> Result<Option<Vec<u8>>, String> {
        let path = |key| self.image_path(snapshot, reference, kind, key);
        let key = self.image_key(snapshot);
        let mut older = Vec::with_capacity(2);
        if matches!(key, ImageKey::ManagedLocal) {
            older.push(path(ImageKey::Shared));
        }
        older.push(path(ImageKey::Account));
        self.images.read(&path(key), &older)
    }
    /// Share immutable catalogue art across accounts of the same authority and catalogue version.
    /// The native caller must separately admit the reference through the active account projection.
    pub fn save_image(
        &self,
        snapshot: &Value,
        reference: &str,
        kind: &str,
        bytes: &[u8],
    ) -> Result<(), String> {
        self.save_image_at(snapshot, reference, kind, bytes, self.image_revision()?)
    }
    /// Publish only if the caller's captured image revision survived a concurrent clear.
    pub fn save_image_at(
        &self,
        snapshot: &Value,
        reference: &str,
        kind: &str,
        bytes: &[u8],
        revision: u64,
    ) -> Result<(), String> {
        if bytes.len() as u64 > MAX_IMAGE {
            return Err("Image trop grande pour le cache.".into());
        }
        self.images.save(
            &self.image_path(snapshot, reference, kind, self.image_key(snapshot)),
            bytes,
            revision,
        )
    }
    fn image_key(&self, snapshot: &Value) -> ImageKey {
        if self.managed_local && valid_demand(&snapshot["catalogueOnDemand"]) {
            ImageKey::ManagedLocal
        } else {
            ImageKey::Shared
        }
    }

    fn image_path(&self, snapshot: &Value, reference: &str, kind: &str, key: ImageKey) -> PathBuf {
        let mut hash = std::collections::hash_map::DefaultHasher::new();
        let (authority, namespace) = match key {
            // The data directory identifies the owned engine across its ephemeral port changes.
            ImageKey::ManagedLocal => ("managed-local".into(), "shared-artwork-v3".into()),
            ImageKey::Shared => (snapshot["server"].to_string(), "shared-artwork-v2".into()),
            ImageKey::Account => (
                snapshot["server"].to_string(),
                snapshot["accountId"].to_string(),
            ),
        };
        for value in [
            authority,
            namespace,
            snapshot["scannedAt"].to_string(),
            reference.to_owned(),
            kind.to_owned(),
        ] {
            value.hash(&mut hash);
        }
        if let Some(revision) = snapshot["catalogueOnDemand"]["revision"].as_str() {
            revision.hash(&mut hash);
        }
        self.root
            .join("artwork")
            .join(format!("{:016x}.image", hash.finish()))
    }
}
fn strip_parental_metadata(snapshot: &mut Value) -> bool {
    let mut removed = false;
    if let Some(fields) = snapshot.as_object_mut() {
        for key in ["parentalPolicy", "parentalEnabled", "parentalRevision"] {
            removed |= fields.remove(key).is_some();
        }
    }
    removed
}
pub(crate) fn valid_demand(value: &Value) -> bool {
    value
        .as_object()
        .is_some_and(|fields| fields.len() == 5 + usize::from(fields.contains_key("years")))
        && ["artists", "albums", "labels", "tracks"].iter().all(|key| {
            value[key]
                .as_u64()
                .is_some_and(|count| count <= u64::from(u32::MAX))
        })
        && match value.get("years") {
            None | Some(Value::Null) => true,
            Some(Value::Array(range)) if range.len() == 2 => range[0]
                .as_u64()
                .zip(range[1].as_u64())
                .is_some_and(|(low, high)| {
                    (1..=9999).contains(&low) && low <= high && high <= 9999
                }),
            _ => false,
        }
        && value["revision"].as_str().is_some_and(|revision| {
            !revision.is_empty()
                && revision.len() <= 20
                && revision.bytes().all(|byte| byte.is_ascii_digit())
        })
}

/// Validate a bounded projection before process-only retention or public-cache publication.
pub fn validate(snapshot: &Value) -> Result<(), String> {
    if snapshot.get("catalogueOnDemand").is_some_and(|value| {
        !valid_demand(value)
            || snapshot["tracksOnDemand"] != true
            || snapshot.get("labels").is_some()
            || !["artists", "albums"]
                .iter()
                .all(|key| snapshot[key].as_array().is_some_and(Vec::is_empty))
    }) || ["tracks", "labels"]
        .iter()
        .any(|key| snapshot.get(key).is_some_and(|value| !value.is_array()))
        || snapshot.get("tracksOnDemand").is_some_and(|value| {
            value != &Value::Bool(true)
                || snapshot.get("tracks").is_some()
                || snapshot["parentalEnabled"] == true
        })
        || !snapshot["artists"].is_array()
        || !snapshot["albums"].is_array()
        || snapshot["server"].as_str().is_none()
        || snapshot["accountId"].as_str().is_none()
    {
        Err("Format de cache incompatible.".into())
    } else {
        Ok(())
    }
}
pub(crate) fn booklet_identity(reference: &str, id: &str) -> Result<(), String> {
    if !reference.starts_with("release:")
        || reference.len() <= 8
        || reference.len() > 4096
        || reference.chars().any(char::is_control)
        || id.len() != 16
        || !id.bytes().all(|b| b.is_ascii_hexdigit())
    {
        return Err("Référence de livret invalide.".into());
    }
    Ok(())
}
pub(crate) fn booklet_pdf(bytes: &[u8]) -> Result<(), String> {
    if bytes.len() as u64 > MAX_BOOKLET || !bytes.starts_with(b"%PDF-") {
        return Err("Document PDF invalide ou trop grand.".into());
    }
    Ok(())
}
pub(crate) fn read(path: &Path, limit: u64) -> Result<Option<Vec<u8>>, String> {
    let metadata = match fs::symlink_metadata(path) {
        Ok(value) => value,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(None),
        Err(_) => return Err("Cache inaccessible.".into()),
    };
    if !metadata.is_file() || metadata.file_type().is_symlink() || metadata.len() > limit {
        return Err("Cache invalide ou trop grand.".into());
    }
    let file = fs::File::open(path).map_err(|_| "Cache inaccessible.".to_string())?;
    let mut bytes = Vec::new();
    file.take(limit + 1)
        .read_to_end(&mut bytes)
        .map_err(|_| "Lecture du cache interrompue.".to_string())?;
    if bytes.len() as u64 > limit {
        return Err("Cache trop grand.".into());
    }
    Ok(Some(bytes))
}
pub(crate) fn write_atomic(path: &Path, bytes: &[u8]) -> Result<(), String> {
    static NEXT: AtomicU64 = AtomicU64::new(1);
    let folder = path.parent().ok_or("Emplacement du cache invalide.")?;
    fs::create_dir_all(folder).map_err(|_| "Dossier du cache inaccessible.".to_string())?;
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(folder, fs::Permissions::from_mode(0o700))
            .map_err(|_| "Permissions du cache inaccessibles.".to_string())?;
    }
    let temporary = folder.join(format!(
        ".cache-{}-{}.tmp",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed)
    ));
    let result = (|| {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&temporary)?;
        file.write_all(bytes)?;
        file.sync_all()?;
        fs::rename(&temporary, path)
    })()
    .map_err(|_: std::io::Error| "Enregistrement du cache impossible.".to_string());
    if result.is_err() {
        let _ = fs::remove_file(&temporary);
    }
    result
}
#[cfg(test)]
#[path = "cache_tests.rs"]
mod tests;

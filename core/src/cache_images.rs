//! Shared device quota for the local and remote artwork directories.
use super::{MAX_IMAGE, read, write_atomic};
use std::collections::{BTreeSet, HashMap};
use std::fs::{self, OpenOptions};
use std::io::ErrorKind;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use std::time::SystemTime;

const MIB: u64 = 1024 * 1024;
const DEFAULT_MIB: u32 = 1024;
const MAX_MIB: u32 = 65_536;
const INACCESSIBLE: &str = "Cache des images inaccessible.";
const INVALID_PATH: &str = "Emplacement du cache invalide.";
const INVALID_LIMIT: &str = "Plafond du cache des images invalide.";

/// Disk usage counts image file lengths for both catalogue sources on this device.
pub struct ImageCacheUsage {
    /// Sum of the stored image file lengths.
    pub used_bytes: u64,
    /// Persisted device quota in MiB.
    pub limit_mib: u32,
    /// Maximum accepted quota in MiB.
    pub max_mib: u32,
}

pub(super) struct Images {
    root: PathBuf,
    index: Mutex<Index>,
}

#[derive(Default)]
struct Index {
    stamps: Option<[Option<SystemTime>; 2]>,
    order: BTreeSet<(SystemTime, PathBuf)>,
    entries: HashMap<PathBuf, (SystemTime, u64)>,
    used: u64,
}

impl Images {
    pub(super) fn new(root: PathBuf) -> Self {
        Self {
            root,
            index: Mutex::default(),
        }
    }

    pub(super) fn revision(&self) -> Result<u64, String> {
        let path = self.root.join("image-cache-revision.json");
        match read(&path, 32)? {
            Some(bytes) => serde_json::from_slice(&bytes).map_err(|_| INACCESSIBLE.into()),
            None => Ok(0),
        }
    }

    fn retire_downloads(&self) -> Result<(), String> {
        let revision = self.revision()?.checked_add(1).ok_or(INACCESSIBLE)?;
        write_atomic(
            &self.root.join("image-cache-revision.json"),
            revision.to_string().as_bytes(),
        )
    }

    pub(super) fn usage(&self, limit: Option<u32>, clear: bool) -> Result<ImageCacheUsage, String> {
        if limit.is_some_and(|limit| limit > MAX_MIB) {
            return Err(INVALID_LIMIT.into());
        }
        self.locked(|index, folders, stored| {
            let limit_mib = limit.unwrap_or(stored);
            if clear {
                self.retire_downloads()?;
            }
            index.trim(if clear { 0 } else { u64::from(limit_mib) * MIB })?;
            if let Some(limit) = limit {
                write_atomic(&self.limit_path(), limit.to_string().as_bytes())?;
            }
            index.stamps = Some(stamps(folders)?);
            Ok(ImageCacheUsage {
                used_bytes: index.used,
                limit_mib,
                max_mib: MAX_MIB,
            })
        })
    }

    pub(super) fn read(&self, path: &Path, older: &[PathBuf]) -> Result<Option<Vec<u8>>, String> {
        self.locked(|index, folders, limit| {
            index.trim(u64::from(limit) * MIB)?;
            index.stamps = Some(stamps(folders)?);
            if let Some(bytes) = read(path, MAX_IMAGE)? {
                index.touch(path, bytes.len() as u64);
                return Ok(Some(bytes));
            }
            for legacy in older {
                if let Some(bytes) = read(legacy, MAX_IMAGE)? {
                    index.touch(legacy, bytes.len() as u64);
                    index.save(path, &bytes, limit)?;
                    index.stamps = Some(stamps(folders)?);
                    return Ok(Some(bytes));
                }
            }
            Ok(None)
        })
    }

    pub(super) fn save(&self, path: &Path, bytes: &[u8], revision: u64) -> Result<(), String> {
        self.locked(|index, folders, limit| {
            if revision == self.revision()? {
                index.save(path, bytes, limit)?;
                index.stamps = Some(stamps(folders)?);
            }
            Ok(())
        })
    }

    pub(super) fn remove(&self, paths: &[PathBuf]) -> Result<ImageCacheUsage, String> {
        self.locked(|index, folders, limit_mib| {
            self.retire_downloads()?;
            for path in paths {
                match fs::remove_file(path) {
                    Ok(()) => {}
                    Err(error) if error.kind() == ErrorKind::NotFound => {}
                    Err(_) => {
                        index.stamps = None;
                        return Err("Suppression du cache impossible.".into());
                    }
                }
                index.remove(path);
            }
            index.stamps = Some(stamps(folders)?);
            Ok(ImageCacheUsage {
                used_bytes: index.used,
                limit_mib,
                max_mib: MAX_MIB,
            })
        })
    }

    pub(super) fn clear_source(&self, folder: &Path) -> Result<(), String> {
        self.locked(|index, _, _| {
            self.retire_downloads()?;
            match fs::remove_dir_all(folder) {
                Ok(()) => index.stamps = None,
                Err(error) if error.kind() == ErrorKind::NotFound => {}
                Err(_) => return Err("Suppression du cache impossible.".into()),
            }
            Ok(())
        })
    }

    fn limit_path(&self) -> PathBuf {
        self.root.join("image-cache-limit.json")
    }

    fn locked<T>(
        &self,
        operation: impl FnOnce(&mut Index, &[PathBuf; 2], u32) -> Result<T, String>,
    ) -> Result<T, String> {
        let mut index = self.index.lock().map_err(|_| INACCESSIBLE)?;
        directory_stamp(&self.root)?;
        fs::create_dir_all(&self.root).map_err(|_| INACCESSIBLE)?;
        let path = self.root.join(".image-cache.lock");
        match fs::symlink_metadata(&path) {
            Ok(meta) if meta.is_file() => {}
            Err(error) if error.kind() == ErrorKind::NotFound => {}
            _ => return Err(INVALID_PATH.into()),
        }
        let lock = OpenOptions::new()
            .write(true)
            .create(true)
            .truncate(false)
            .open(path)
            .map_err(|_| INACCESSIBLE)?;
        // Separate Phémios processes share the same preference and directories.
        lock.lock().map_err(|_| INACCESSIBLE)?;
        let local = self.root.join("local");
        directory_stamp(&local)?;
        let folders = [self.root.join("artwork"), local.join("artwork")];
        let current = stamps(&folders)?;
        if index.stamps != Some(current) {
            *index = Index::load(&folders, current)?;
        }
        let limit = match read(&self.limit_path(), 32)? {
            Some(bytes) => serde_json::from_slice::<u32>(&bytes)
                .ok()
                .filter(|limit| *limit <= MAX_MIB)
                .ok_or(INVALID_LIMIT)?,
            None => DEFAULT_MIB,
        };
        operation(&mut index, &folders, limit)
    }
}

impl Index {
    fn load(folders: &[PathBuf; 2], stamps: [Option<SystemTime>; 2]) -> Result<Self, String> {
        let mut index = Self {
            stamps: Some(stamps),
            ..Self::default()
        };
        for folder in folders {
            let entries = match fs::read_dir(folder) {
                Ok(entries) => entries,
                Err(error) if error.kind() == ErrorKind::NotFound => continue,
                Err(_) => return Err(INACCESSIBLE.into()),
            };
            for entry in entries {
                let entry = entry.map_err(|_| INACCESSIBLE)?;
                let name = entry.file_name();
                let image = name.to_str().and_then(|name| name.strip_suffix(".image"));
                if !image.is_some_and(|hash| {
                    hash.len() == 16 && hash.bytes().all(|b| b.is_ascii_hexdigit())
                }) {
                    continue;
                }
                let meta = entry.metadata().map_err(|_| INACCESSIBLE)?;
                if meta.is_file() {
                    index.insert(
                        &entry.path(),
                        meta.modified().unwrap_or(SystemTime::UNIX_EPOCH),
                        meta.len(),
                    );
                }
            }
        }
        Ok(index)
    }

    fn insert(&mut self, path: &Path, time: SystemTime, size: u64) {
        self.remove(path);
        self.used += size;
        self.entries.insert(path.to_owned(), (time, size));
        self.order.insert((time, path.to_owned()));
    }

    fn remove(&mut self, path: &Path) {
        if let Some((time, size)) = self.entries.remove(path) {
            self.order.remove(&(time, path.to_owned()));
            self.used -= size;
        }
    }

    fn touch(&mut self, path: &Path, size: u64) {
        let now = SystemTime::now();
        // Preserve the in-process access order even if the timestamp cannot be written.
        let _ = OpenOptions::new()
            .write(true)
            .open(path)
            .and_then(|file| file.set_modified(now));
        self.insert(path, now, size);
    }

    fn save(&mut self, path: &Path, bytes: &[u8], limit: u32) -> Result<(), String> {
        let limit = u64::from(limit) * MIB;
        let size = bytes.len() as u64;
        if limit == 0 || size > limit {
            return self.trim(limit);
        }
        // Keep an existing copy out of the eviction set while replacing it.
        self.remove(path);
        let result = self
            .trim(limit - size)
            .and_then(|()| write_atomic(path, bytes));
        if result.is_err() {
            self.stamps = None;
        }
        result?;
        self.insert(path, SystemTime::now(), size);
        Ok(())
    }

    fn trim(&mut self, limit: u64) -> Result<(), String> {
        while let Some((time, path)) = self.order.first().cloned() {
            if self.used <= limit && limit != 0 {
                break;
            }
            // Another application instance may have read this file since the last scan.
            if let Ok(meta) = fs::symlink_metadata(&path)
                && let Ok(modified) = meta.modified()
                && modified > time
                && limit != 0
            {
                self.insert(&path, modified, meta.len());
                continue;
            }
            match fs::remove_file(&path) {
                Ok(()) => {}
                Err(error) if error.kind() == ErrorKind::NotFound => {}
                Err(_) => return Err("Suppression du cache impossible.".into()),
            }
            self.remove(&path);
        }
        Ok(())
    }
}

fn stamps(folders: &[PathBuf; 2]) -> Result<[Option<SystemTime>; 2], String> {
    Ok([directory_stamp(&folders[0])?, directory_stamp(&folders[1])?])
}

fn directory_stamp(path: &Path) -> Result<Option<SystemTime>, String> {
    match fs::symlink_metadata(path) {
        Ok(meta) if meta.is_dir() => meta.modified().map(Some).map_err(|_| INACCESSIBLE.into()),
        Err(error) if error.kind() == ErrorKind::NotFound => Ok(None),
        _ => Err(INVALID_PATH.into()),
    }
}

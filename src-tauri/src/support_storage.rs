//! Best-effort allocated space of the watched local folders on the executable's volume.
use std::{
    collections::HashSet,
    fs,
    os::unix::fs::MetadataExt,
    path::{Path, PathBuf},
    sync::{
        atomic::{AtomicBool, Ordering},
        mpsc,
    },
    time::{Duration, Instant},
};

pub(super) fn library_bytes(
    exe: PathBuf,
    roots: impl FnOnce() -> Option<Vec<PathBuf>> + Send + 'static,
) -> Option<u64> {
    static WALK: AtomicBool = AtomicBool::new(false);
    within_budget(&WALK, Duration::from_secs(2), move |until| {
        let mut remaining = 1_000_000;
        measure(&exe, roots()?, || {
            remaining -= 1;
            remaining > 0 && Instant::now() < until
        })
    })
}

struct WalkPermit(&'static AtomicBool);

impl Drop for WalkPermit {
    fn drop(&mut self) {
        self.0.store(false, Ordering::Release);
    }
}

// Filesystem calls can block past the deadline. Return without the estimate;
// keep the single worker's permit until the OS call actually returns.
fn within_budget(
    slot: &'static AtomicBool,
    duration: Duration,
    work: impl FnOnce(Instant) -> Option<u64> + Send + 'static,
) -> Option<u64> {
    if slot.swap(true, Ordering::AcqRel) {
        return None;
    }
    let permit = WalkPermit(slot);
    let until = Instant::now() + duration;
    let (done, result) = mpsc::sync_channel(1);
    std::thread::Builder::new()
        .name("phemios-storage-measurement".into())
        .spawn(move || {
            let bytes = (Instant::now() < until)
                .then(|| work(until))
                .flatten()
                .filter(|_| Instant::now() < until);
            drop(permit);
            let _ = done.send(bytes);
        })
        .ok()?;
    result
        .recv_timeout(until.saturating_duration_since(Instant::now()))
        .ok()
        .flatten()
}

fn measure(exe: &Path, roots: Vec<PathBuf>, mut budget: impl FnMut() -> bool) -> Option<u64> {
    if !budget() {
        return None;
    }
    let device = fs::metadata(exe).ok()?.dev();
    let mut admitted = Vec::new();
    let mut canonical = Vec::with_capacity(roots.len());
    for root in roots {
        if !budget() {
            return None;
        }
        canonical.push(fs::canonicalize(root).ok()?);
    }
    canonical.sort_unstable();
    for root in canonical {
        if !budget() {
            return None;
        }
        if !admitted
            .iter()
            .any(|parent: &PathBuf| root.starts_with(parent))
            && fs::metadata(&root).ok()?.dev() == device
        {
            admitted.push(root);
        }
    }

    let mut bytes = 0u64;
    let mut seen_links = HashSet::new();
    for root in admitted {
        if !budget() {
            return None;
        }
        let mut folders = vec![fs::read_dir(root).ok()?];
        while let Some(folder) = folders.last_mut() {
            if !budget() {
                return None;
            }
            let Some(entry) = folder.next() else {
                folders.pop();
                continue;
            };
            let entry = entry.ok()?;
            let metadata = entry.metadata().ok()?;
            if metadata.dev() != device {
                continue;
            }
            if metadata.is_dir() {
                folders.push(fs::read_dir(entry.path()).ok()?);
            } else if metadata.is_file()
                && (metadata.nlink() == 1 || seen_links.insert(metadata.ino()))
            {
                bytes = bytes.checked_add(metadata.blocks().checked_mul(512)?)?;
            }
        }
    }
    Some(bytes)
}

#[cfg(test)]
#[path = "support_storage_tests.rs"]
mod tests;

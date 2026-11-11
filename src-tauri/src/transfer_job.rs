//! One staged original; at most two destination copies/conversions run simultaneously.
use super::*;
use std::{fs, path::Path};
pub(super) fn options(value: &Value) -> Result<(), String> {
    if value.as_object().is_none_or(|v| {
        v.keys().any(|key| {
            ![
                "format",
                "verify",
                "replace",
                "includeExcluded",
                "includeExtras",
            ]
            .contains(&key.as_str())
        })
    }) || value.get("includeExtras").is_some_and(|v| !v.is_boolean())
        || value
            .get("includeExcluded")
            .is_some_and(|value| !value.is_boolean())
        || !matches!(
            value["format"].as_str(),
            Some("original" | "mp3" | "aac" | "opus" | "flac" | "wav")
        )
        || !value["verify"].is_boolean()
        || !value["replace"].is_boolean()
    {
        return Err("Options de transfert invalides.".into());
    }
    Ok(())
}
struct Workspace(PathBuf);
impl Drop for Workspace {
    fn drop(&mut self) {
        let _ = fs::remove_dir_all(&self.0);
    }
}
fn workspace(root: &Path) -> Result<Workspace, String> {
    // The root is app-owned and exclusive creation prevents another job from redirecting a file.
    fs::create_dir_all(root).map_err(|_| "Cache de transfert indisponible.")?;
    let metadata = fs::symlink_metadata(root).map_err(|_| "Cache de transfert indisponible.")?;
    if !metadata.is_dir() || metadata.file_type().is_symlink() {
        return Err("Cache de transfert non sécurisé.".into());
    }
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        fs::set_permissions(root, fs::Permissions::from_mode(0o700))
            .map_err(|_| "Permissions de transfert indisponibles.")?;
    }
    let mut random = [0; 16];
    getrandom_bytes(&mut random)?;
    let path = root.join(
        random
            .iter()
            .map(|b| format!("{b:02x}"))
            .collect::<String>(),
    );
    let mut builder = fs::DirBuilder::new();
    #[cfg(unix)]
    {
        use std::os::unix::fs::DirBuilderExt;
        builder.mode(0o700);
    }
    builder
        .create(&path)
        .map_err(|_| "Cache de transfert occupé.")?;
    Ok(Workspace(path))
}
fn getrandom_bytes(bytes: &mut [u8]) -> Result<(), String> {
    // Engine certificates already expose a native random source through this bounded helper.
    phemios_core::transfer_random(bytes)
}
pub(super) fn run(transfer: Arc<Transfers>, preview: Preview, executable: PathBuf, root: PathBuf) {
    let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| {
        execute(&transfer, &preview, &executable, &root)
    }))
    .unwrap_or_else(|_| Err("Le processus de transfert a été interrompu.".into()));
    if let Err(error) = result {
        let phase = if transfer.cancel.load(Ordering::Acquire) {
            "canceled"
        } else {
            "failed"
        };
        let mut status = transfer.status.lock().unwrap_or_else(|e| e.into_inner());
        status["phase"] = phase.into();
        status["error"] = error.into();
    } else {
        let mut status = transfer.status.lock().unwrap_or_else(|e| e.into_inner());
        status["phase"] = "complete".into();
    }
    transfer.running.store(false, Ordering::Release);
}
fn execute(
    transfer: &Transfers,
    preview: &Preview,
    executable: &Path,
    root: &Path,
) -> Result<(), String> {
    preview.confirm_destination()?;
    let work = workspace(root)?;
    // One staged file bounds disk use; a failed or canceled job removes its private work tree.
    for (index, item) in preview.items.iter().enumerate() {
        let valid = || {
            item.owner.confirm()?;
            if transfer.cancel.load(Ordering::Acquire) {
                return Err("Transfert arrêté. Les fichiers terminés sont conservés.".into());
            }
            Ok(())
        };
        valid()?;
        item.owner
            .client
            .require_unrestricted_download_admitted(valid)?;
        preview.confirm_destination()?;
        let source = work.0.join("music");
        let data = work.0.join("catalog");
        let output = work.0.join("converted");
        fs::create_dir_all(&source).map_err(|_| "Cache de transfert indisponible.")?;
        let path = source.join(&item.relative);
        fs::create_dir_all(path.parent().ok_or("Chemin de copie invalide.")?)
            .map_err(|_| "Cache de transfert indisponible.")?;
        let update = |phase: &str, current: u64| {
            transfer.update(json!({"phase":phase,"done":index * (1 + preview.additional.len()),"total":preview.items.len() * (1 + preview.additional.len()),"current":item.relative.to_string_lossy(),"file_bytes":current,"file_total":item.bytes}))
        };
        update("downloading", 0);
        let published = std::cell::Cell::new(std::time::Instant::now());
        let export = if preview.options["includeExcluded"] == true {
            Client::export_original
        } else {
            Client::export_selected_original
        };
        export(
            &item.owner.client,
            &item.reference,
            &item.stamp,
            item.bytes,
            &path,
            &valid,
            &|n| {
                if n == item.bytes
                    || published.get().elapsed() >= std::time::Duration::from_millis(100)
                {
                    published.set(std::time::Instant::now());
                    update("downloading", n);
                }
            },
        )?;
        for companion in &item.companions {
            valid()?;
            let path = source.join(&companion.relative);
            fs::create_dir_all(path.parent().ok_or("Chemin de fichier associé invalide.")?)
                .map_err(|_| "Cache de transfert indisponible.")?;
            phemios_core::folder_download::download_exact(
                &item.owner.client,
                &companion.id,
                &companion.revision,
                companion.bytes,
                &path,
                &valid,
            )?;
        }
        valid()?;
        preview.confirm_destination()?;
        let destinations = preview.destinations().collect::<Vec<_>>();
        let completed = std::sync::atomic::AtomicUsize::new(0);
        phemios_core::transfer_parallel::destinations(destinations.len(), |destination| {
            let progress = |phase: &str, bytes: u64| {
                // Read the shared count under the publication lock, so concurrent
                // destinations cannot publish an older count after a newer one.
                if let Ok(mut status) = transfer.status.lock() {
                    *status = json!({"phase":phase,"done":index * destinations.len() + completed.load(Ordering::Acquire),"total":preview.items.len() * destinations.len(),"current":item.relative.to_string_lossy(),"file_bytes":bytes,"file_total":item.bytes,"destination":destination+1});
                }
            };
            let target_data = data.join(destination.to_string());
            let target_output = output.join(destination.to_string());
            publish_target(
                destinations[destination],
                &preview.options,
                item,
                executable,
                (&source, &target_data, &target_output),
                &valid,
                &progress,
            )?;
            completed.fetch_add(1, Ordering::AcqRel);
            progress("copying", item.bytes);
            Ok(())
        })?;

        for folder in [&source, &data, &output] {
            if folder.exists() {
                fs::remove_dir_all(folder).map_err(|_| "Nettoyage temporaire impossible.")?;
            }
        }
        transfer.update(json!({"phase":"copying","done":(index+1) * (1 + preview.additional.len()),"total":preview.items.len() * (1 + preview.additional.len())}));
    }
    Ok(())
}
fn publish_target(
    destination: (&Target, Option<&roots::Protection>),
    options: &Value,
    item: &Item,
    executable: &Path,
    paths: (&Path, &Path, &Path),
    valid: &(dyn Fn() -> Result<(), String> + Sync),
    update: &dyn Fn(&str, u64),
) -> Result<(), String> {
    let (source, data, output) = paths;
    let target = destination.0;

    if let Target::Mounted(mount) = target {
        if mount.apple_ipod() {
            update("ipod", item.bytes);
            // An in-flight iPod database commit is allowed to finish before canceling.
            phemios_transfer::sync_ipod(
                mount,
                source,
                source.parent().ok_or("Cache de transfert invalide.")?,
                "max",
                &|| {
                    confirm_target(destination)?;
                    item.owner.confirm()
                },
            )?;
            valid()?;
        } else {
            copy(
                executable,
                source,
                data,
                mount.path(),
                options,
                &|| {
                    confirm_target(destination)?;
                    valid()
                },
                update,
            )?;
        }
    } else if let Target::Mtp(target) = target {
        fs::create_dir_all(output).map_err(|_| "Cache de conversion indisponible.")?;
        let mut options = options.clone();
        options["replace"] = false.into();
        copy(executable, source, data, output, &options, valid, update)?;
        let files = output_files(output, options["includeExtras"] == true)?;
        for (relative, path) in files {
            update("mtp", item.bytes);
            target.upload(&relative, &path, options["verify"] == true, &valid)?;
        }
    }
    Ok(())
}

fn copy(
    executable: &Path,
    source: &Path,
    data: &Path,
    destination: &Path,
    options: &Value,
    valid: &dyn Fn() -> Result<(), String>,
    update: &dyn Fn(&str, u64),
) -> Result<(), String> {
    update("preparing", 0);
    phemios_transfer::run_engine(
        executable,
        &[
            "scan".into(),
            source.to_string_lossy().into_owned(),
            format!("--data={}", data.display()),
            "--threads=1".into(),
            "--json".into(),
        ],
        valid,
    )?;
    update("copying", 0);
    let mut args = vec![
        "copy".into(),
        destination.to_string_lossy().into_owned(),
        format!("--data={}", data.display()),
        "--threads=1".into(),
        "--safe-names".into(),
        format!(
            "--extras={}",
            if options["includeExtras"] == true {
                "all"
            } else {
                "none"
            }
        ),
    ];
    if options["format"] != "original" {
        args.push(format!(
            "--compress={}",
            options["format"].as_str().ok_or("Format invalide.")?
        ));
    }
    if options["verify"] == true {
        args.extend(["--verify".into(), "--verify-existing".into()]);
    }
    if options["replace"] == true {
        args.push("--replace".into());
    }
    phemios_transfer::run_engine(executable, &args, valid)
}
fn output_files(root: &Path, extras: bool) -> Result<Vec<(PathBuf, PathBuf)>, String> {
    fn walk(root: &Path, path: &Path, out: &mut Vec<(PathBuf, PathBuf)>) -> Result<(), String> {
        for entry in fs::read_dir(path).map_err(|_| "Conversion illisible.")? {
            let entry = entry.map_err(|_| "Conversion illisible.")?;
            let kind = entry.file_type().map_err(|_| "Conversion illisible.")?;
            if kind.is_symlink() {
                return Err("Lien symbolique refusé dans la conversion.".into());
            }
            if kind.is_dir() {
                walk(root, &entry.path(), out)?;
            } else if kind.is_file() {
                out.push((
                    entry
                        .path()
                        .strip_prefix(root)
                        .map_err(|_| "Conversion invalide.")?
                        .to_owned(),
                    entry.path(),
                ));
            }
        }
        Ok(())
    }
    let mut files = Vec::new();
    walk(root, root, &mut files)?;
    if files.is_empty() || files.len() > 2049 || (!extras && files.len() != 1) {
        return Err("La conversion n’a pas produit exactement une piste.".into());
    }
    Ok(files)
}

#[cfg(test)]
#[path = "transfer_live_tests.rs"]
mod live_tests;
#[cfg(test)]
#[path = "transfer_job_tests.rs"]
mod tests;

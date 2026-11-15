//! Local support facts are collected on demand; paths and identifiers are discarded.
use crate::aede::{Aede, blocking, bridge};
use serde_json::{Value, json};
use std::path::Path;
use tauri::{AppHandle, Manager, State};
use tauri_plugin_dialog::DialogExt;

#[cfg(unix)]
#[path = "support_storage.rs"]
mod support_storage;

fn command(program: &str, args: &[&str]) -> Option<String> {
    let out = std::process::Command::new(program)
        .args(args)
        .env("LC_ALL", "C")
        .output()
        .ok()?;
    out.status
        .success()
        .then(|| String::from_utf8(out.stdout).ok())
        .flatten()
}

fn os_version(value: &str) -> Option<&str> {
    let value = value.trim();
    (!value.is_empty()
        && value.len() <= 96
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b".-_".contains(&b)))
    .then_some(value)
}

#[cfg(unix)]
fn storage(path: &Path) -> Option<Value> {
    let out = command("/bin/df", &["-Pk", path.to_str()?])?;
    let line = out.lines().nth(1)?;
    let mut columns = line.split_whitespace().skip(1);
    let kib = |value: &str| value.parse::<u64>().ok()?.checked_mul(1024);
    let capacity = kib(columns.next()?)?;
    let free = kib(columns.nth(1)?)?;
    Some(json!({"capacityBytes":capacity,"freeBytes":free}))
}

#[cfg(windows)]
fn storage(path: &Path) -> Option<Value> {
    let drive = path.to_str()?.as_bytes();
    if drive.get(1) != Some(&b':') || !drive.first()?.is_ascii_alphabetic() {
        return None;
    }
    let script = format!(
        "$d=[System.IO.DriveInfo]::new('{}');$d.TotalSize;$d.AvailableFreeSpace",
        char::from(drive[0])
    );
    let out = command(
        "powershell.exe",
        &["-NoProfile", "-NonInteractive", "-Command", &script],
    )?;
    let mut lines = out.lines();
    let capacity = lines.next()?.trim().parse::<u64>().ok()?;
    let free = lines.next()?.trim().parse::<u64>().ok()?;
    Some(json!({"capacityBytes":capacity,"freeBytes":free}))
}

fn cpu_model() -> Option<String> {
    let value = if cfg!(target_os = "macos") {
        command("/usr/sbin/sysctl", &["-n", "machdep.cpu.brand_string"])?
    } else if cfg!(target_os = "linux") {
        std::fs::read_to_string("/proc/cpuinfo")
            .ok()?
            .lines()
            .find_map(|line| {
                let (key, value) = line.split_once(':')?;
                (key.trim() == "model name").then(|| value.trim().to_owned())
            })?
    } else {
        return None;
    };
    let value = value.trim();
    (!value.is_empty()
        && value.len() <= 100
        && value
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b" _-.()+@/".contains(&byte)))
    .then(|| value.to_string())
}

fn memory_bytes() -> Option<u64> {
    #[cfg(target_os = "macos")]
    return command("/usr/sbin/sysctl", &["-n", "hw.memsize"])?
        .trim()
        .parse()
        .ok();
    #[cfg(target_os = "linux")]
    return std::fs::read_to_string("/proc/meminfo")
        .ok()?
        .lines()
        .find_map(|line| line.strip_prefix("MemTotal:"))?
        .split_whitespace()
        .next()?
        .parse::<u64>()
        .ok()?
        .checked_mul(1024);
    #[cfg(windows)]
    return command(
        "powershell.exe",
        &[
            "-NoProfile",
            "-NonInteractive",
            "-Command",
            "(Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory",
        ],
    )?
    .trim()
    .parse()
    .ok();
    #[cfg(not(any(target_os = "macos", target_os = "linux", windows)))]
    return None;
}

fn thermal_state() -> Option<&'static str> {
    if !cfg!(target_os = "macos") {
        return None;
    }
    let level = command(
        "/usr/bin/osascript",
        &[
            "-l",
            "JavaScript",
            "-e",
            "ObjC.import('Foundation'); $.NSProcessInfo.processInfo.thermalState",
        ],
    )?;
    match level.trim() {
        "0" => Some("nominal"),
        "1" => Some("fair"),
        "2" => Some("serious"),
        "3" => Some("critical"),
        _ => None,
    }
}

fn local_catalogue(app_dir: &Path) -> Option<Value> {
    let engine = app_dir.join("local-engine/engine");
    for (name, backend) in [("catalog.sqlite3", "sqlite"), ("catalog.json", "json")] {
        match engine.join(name).symlink_metadata() {
            Ok(file) if file.is_file() => {
                return Some(json!({"backend":backend,"sizeBytes":file.len()}));
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => {}
            _ => return Some(json!({"backend":"unknown","state":"unavailable"})),
        }
    }
    None
}

#[tauri::command]
pub(crate) async fn support_host(
    version: u32,
    app: AppHandle,
    state: State<'_, Aede>,
) -> Result<Value, String> {
    bridge(version)?;
    let dir = app
        .path()
        .app_data_dir()
        .map_err(|_| "Données locales indisponibles.")?;
    let engine = state.engine.clone();
    blocking(move || {
        let release = if cfg!(target_os = "macos") {
            command("/usr/bin/sw_vers", &["-productVersion"])
        } else if cfg!(windows) {
            command(
                "powershell.exe",
                &[
                    "-NoProfile",
                    "-NonInteractive",
                    "-Command",
                    "[Environment]::OSVersion.Version.ToString()",
                ],
            )
        } else {
            command("/bin/uname", &["-r"])
        };
        let app_storage = std::env::current_exe().ok().and_then(|exe| {
            let volume = storage(&exe)?;
            #[cfg(unix)]
            let volume = {
                let mut volume = volume;
                if let Some(bytes) = support_storage::library_bytes(exe, move || {
                    engine
                        .try_lock()
                        .ok()
                        .and_then(|engine| engine.library_roots().ok())
                }) {
                    volume["libraryBytes"] = bytes.into();
                }
                volume
            };
            #[cfg(not(unix))]
            let _ = &engine;
            Some(volume)
        });
        Ok(json!({
            "os":std::env::consts::OS,
            "osVersion":release.as_deref().and_then(os_version),
            "architecture":std::env::consts::ARCH,
            "cpuModel":cpu_model(),
            "logicalCpus":std::thread::available_parallelism().ok().map(|n| n.get()),
            "memoryBytes":memory_bytes(),
            "thermalState":thermal_state(),
            "appStorage":app_storage,
            "localCatalogue":local_catalogue(&dir),
        }))
    })
    .await
}

#[tauri::command]
pub(crate) async fn support_send(version: u32, body: String) -> Result<(), String> {
    bridge(version)?;
    blocking(move || phemios_core::support::send(&body)).await
}

#[tauri::command]
pub(crate) async fn support_save(
    version: u32,
    app: AppHandle,
    body: String,
) -> Result<bool, String> {
    bridge(version)?;
    if body.len() > 256 * 1024
        || !serde_json::from_str::<Value>(&body).is_ok_and(|v| v["schema"] == 1)
    {
        return Err("Rapport de support invalide.".into());
    }
    blocking(move || {
        let Some(file) = app
            .dialog()
            .file()
            .add_filter("JSON", &["json"])
            .set_file_name("phemios-support.json")
            .blocking_save_file()
        else {
            return Ok(false);
        };
        let path = file
            .into_path()
            .map_err(|_| "Destination du diagnostic invalide.")?;
        crate::exports::write_document(&path, &body)?;
        Ok(true)
    })
    .await
}

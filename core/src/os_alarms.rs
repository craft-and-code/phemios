//! Owner-bound launchd jobs contain only the installed App path and an opaque wake-up id.
use crate::{federation::Source, network::Client, private_documents};
use serde_json::json;
use std::path::{Path, PathBuf};
/// OS job identities reuse the protected native account namespace.
pub struct Store(private_documents::Store);
fn valid_id(id: &str) -> bool {
    id.len() == 36
        && id.bytes().enumerate().all(|(i, b)| {
            if [8, 13, 18, 23].contains(&i) {
                b == b'-'
            } else {
                b.is_ascii_hexdigit()
            }
        })
}
/// Accept only the typed alarm startup flag, never a media selector or command.
pub fn wake_id(args: impl IntoIterator<Item = std::ffi::OsString>) -> Option<String> {
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        if arg == "--phemios-alarm" {
            return args
                .next()
                .and_then(|v| v.into_string().ok())
                .filter(|v| valid_id(v));
        }
    }
    None
}
/// The startup source is an enum-like selector, never an account id or credential.
pub fn wake_source(args: impl IntoIterator<Item = std::ffi::OsString>) -> Option<String> {
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        if arg == "--phemios-alarm-source" {
            return args
                .next()
                .and_then(|v| v.into_string().ok())
                .filter(|v| matches!(v.as_str(), "local" | "server"));
        }
    }
    None
}
fn bundle(exe: &Path) -> Option<&Path> {
    let mac = exe.parent()?;
    let contents = mac.parent()?;
    let app = contents.parent()?;
    (mac.file_name()? == "MacOS"
        && contents.file_name()? == "Contents"
        && app.extension()? == "app")
        .then_some(app)
}
/// Development executables and unsupported OSes cannot register durable launch targets.
pub fn supported() -> bool {
    cfg!(target_os = "macos")
        && std::env::current_exe()
            .ok()
            .as_deref()
            .and_then(bundle)
            .is_some()
}
fn xml(s: &str) -> String {
    s.replace('&', "&amp;")
        .replace('<', "&lt;")
        .replace('>', "&gt;")
        .replace('"', "&quot;")
        .replace('\'', "&apos;")
}
fn valid_deadline(now: u128, at: u64) -> bool {
    at.is_multiple_of(60_000)
        && u128::from(at) >= now + 60_000
        && u128::from(at) <= now + 360 * 86400000
}
fn document(
    app: &Path,
    id: &str,
    label: &str,
    source: &str,
    fields: &[u32],
) -> Result<String, String> {
    if !matches!(source, "local" | "server")
        || !valid_id(id)
        || fields.len() != 5
        || !(1..=12).contains(&fields[1])
        || !(1..=31).contains(&fields[2])
        || fields[3] > 23
        || fields[4] > 59
    {
        return Err("Date du réveil système invalide.".into());
    }
    let app = app.to_str().ok_or("Chemin de l’application invalide.")?;
    let date = [
        ("Month", fields[1]),
        ("Day", fields[2]),
        ("Hour", fields[3]),
        ("Minute", fields[4]),
    ]
    .map(|(key, n)| format!("<key>{key}</key><integer>{n}</integer>"))
    .join("");
    Ok(format!(
        r#"<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>Label</key><string>{}</string><key>ProgramArguments</key><array><string>/usr/bin/open</string><string>-a</string><string>{}</string><string>--args</string><string>--phemios-alarm</string><string>{id}</string><string>--phemios-alarm-source</string><string>{source}</string></array><key>StartCalendarInterval</key><dict>{date}</dict><key>ProcessType</key><string>Background</string></dict></plist>"#,
        xml(label),
        xml(app)
    ))
}
impl Store {
    /// The host selects an app-owned directory, never a webview-supplied path.
    pub fn new(root: PathBuf) -> Self {
        Self(private_documents::Store::new(
            root,
            private_documents::Kind::Alarms,
        ))
    }
    /// Register/remove one exact current account's job, with no shell or credentials in its argv.
    pub fn change(
        &self,
        source: Source,
        client: &Client,
        id: &str,
        at: Option<u64>,
    ) -> Result<(), String> {
        if !valid_id(id)
            || !matches!(
                client.account()["account"]["role"].as_str(),
                Some("user" | "admin")
            )
        {
            return Err("Réveil système invalide ou compte en lecture seule.".into());
        }
        if !supported() {
            return Err(
                "Les réveils système nécessitent une App Phémios installée sur macOS.".into(),
            );
        }
        if at.is_some() && source != Source::Local {
            return Err(
                "Le lancement système avec lecture automatique nécessite la bibliothèque locale."
                    .into(),
            );
        }
        let owner = private_documents::owner(source, client)?;
        let mut value = self.0.read(&owner)?.unwrap_or_else(|| json!({"jobs":[]}));
        let jobs = value["jobs"]
            .as_array()
            .filter(|v| v.len() <= 32)
            .ok_or("Réveils système illisibles.")?;
        if jobs
            .iter()
            .any(|v| v.as_str().is_none_or(|id| !valid_id(id)))
        {
            return Err("Réveils système illisibles.".into());
        }
        let owned = self.0.path(&owner);
        let stem = owned
            .file_stem()
            .and_then(|v| v.to_str())
            .ok_or("Identité du réveil invalide.")?;
        let label = format!("fr.mozaiklabs.phemios.{stem}.{id}");
        let home =
            PathBuf::from(std::env::var_os("HOME").ok_or("Dossier de session indisponible.")?);
        let root = home.join("Library/LaunchAgents");
        for path in [&home, &home.join("Library"), &root] {
            crate::private_storage::validate_root(path)?;
        }
        let path = root.join(format!("{label}.plist"));
        if std::fs::symlink_metadata(&path).is_ok_and(|m| !m.is_file()) {
            return Err("Tâche système invalide.".into());
        }
        if let Some(at) = at {
            let now = std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .map_err(|_| "Horloge système invalide.")?
                .as_millis();
            if !valid_deadline(now, at) {
                return Err("Date du réveil système invalide.".into());
            }
            if jobs.iter().any(|v| v == id) || jobs.len() >= 32 || path.exists() {
                return Err("Réveil système existant ou limite atteinte.".into());
            }
            value["jobs"]
                .as_array_mut()
                .ok_or("Réveils système illisibles.")?
                .push(id.into());
            self.0.preflight(&owner, &value)?;
            let fields = String::from_utf8(run(
                "/bin/date",
                &[
                    "-r".into(),
                    (at / 1000).to_string(),
                    "+%Y %m %d %H %M".into(),
                ],
                true,
            )?)
            .map_err(|_| "Horloge système invalide.")?;
            let fields = fields
                .split_whitespace()
                .map(str::parse)
                .collect::<Result<Vec<u32>, _>>()
                .map_err(|_| "Horloge système invalide.")?;
            let exe = std::env::current_exe().map_err(|_| "Application indisponible.")?;
            let text = document(
                bundle(&exe).ok_or("Application installée requise.")?,
                id,
                &label,
                source.name(),
                &fields,
            )?;
            crate::private_storage::create_root(&root)?;
            use std::io::Write;
            let mut opts = std::fs::OpenOptions::new();
            opts.write(true).create_new(true);
            #[cfg(unix)]
            {
                use std::os::unix::fs::OpenOptionsExt;
                opts.mode(0o600);
            }
            let mut file = opts
                .open(&path)
                .map_err(|_| "Création du réveil système impossible.")?;
            let result = (|| {
                file.write_all(text.as_bytes())
                    .map_err(|_| "Écriture du réveil impossible.")?;
                file.sync_all()
                    .map_err(|_| "Écriture du réveil impossible.")?;
                run(
                    "/bin/launchctl",
                    &[
                        "bootstrap".into(),
                        domain()?,
                        path.to_string_lossy().into_owned(),
                    ],
                    false,
                )?;
                self.0.write(&owner, value)
            })();
            if result.is_err()
                && unload(&label)
                    .and_then(|()| {
                        std::fs::remove_file(&path).map_err(|_| "Suppression impossible.".into())
                    })
                    .is_err()
            {
                return Err("Création interrompue. La tâche système n’a pas pu être nettoyée ; réessayez sa suppression.".into());
            }
            result
        } else {
            unload(&label)?;
            match std::fs::remove_file(&path) {
                Ok(()) => {}
                Err(e) if e.kind() == std::io::ErrorKind::NotFound => {}
                Err(_) => return Err("Suppression du réveil système impossible.".into()),
            }
            value["jobs"]
                .as_array_mut()
                .ok_or("Réveils système illisibles.")?
                .retain(|v| v != id);
            self.0.write(&owner, value)
        }
    }
}
fn domain() -> Result<String, String> {
    let uid = String::from_utf8(run("/usr/bin/id", &["-u".into()], true)?)
        .map_err(|_| "Session système indisponible.")?;
    let uid = uid
        .trim()
        .parse::<u32>()
        .map_err(|_| "Session système indisponible.")?;
    Ok(format!("gui/{uid}"))
}
fn unload(label: &str) -> Result<(), String> {
    let target = format!("{}/{label}", domain()?);
    if run("/bin/launchctl", &["bootout".into(), target.clone()], false).is_err()
        && run("/bin/launchctl", &["print".into(), target], false).is_ok()
    {
        return Err("La tâche système est encore chargée. Réessayez.".into());
    }
    Ok(())
}
fn run(program: &str, args: &[String], capture: bool) -> Result<Vec<u8>, String> {
    use std::process::{Command, Stdio};
    use std::time::{Duration, Instant};
    let mut child = Command::new(program)
        .args(args)
        .stdin(Stdio::null())
        .stderr(Stdio::null())
        .stdout(if capture {
            Stdio::piped()
        } else {
            Stdio::null()
        })
        .spawn()
        .map_err(|_| "Planificateur système indisponible.")?;
    let deadline = Instant::now() + Duration::from_secs(5);
    loop {
        match child.try_wait() {
            Ok(Some(s)) if s.success() => {
                return child
                    .wait_with_output()
                    .map(|o| o.stdout)
                    .map_err(|_| "Planificateur système interrompu.".into());
            }
            Ok(Some(_)) => return Err("La tâche système a été refusée.".into()),
            Err(_) => {
                let _ = child.kill();
                let _ = child.wait();
                return Err("Planificateur système interrompu.".into());
            }
            _ => {}
        }
        if Instant::now() >= deadline {
            let _ = child.kill();
            let _ = child.wait();
            return Err("Le planificateur système a expiré.".into());
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}
#[cfg(test)]
#[path = "os_alarms_tests.rs"]
mod tests;

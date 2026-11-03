//! Narrow explicit HTTP(S) and application-owned PDF handoff through fixed system helpers.
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};
/// Accept bounded HTTP(S) URLs without credentials, whitespace, backslashes or nonstandard ports.
pub fn browser_url(value: &str) -> Result<&str, String> {
    if value.len() > 4096
        || value.chars().any(|c| c.is_control() || c.is_whitespace())
        || value.contains('\\')
    {
        return Err("Lien externe invalide.".into());
    }
    let address = value.split('#').next().ok_or("Lien externe invalide.")?;
    let uri: ureq::http::Uri = address.parse().map_err(|_| "Lien externe invalide.")?;
    let https = uri
        .scheme_str()
        .is_some_and(|s| s.eq_ignore_ascii_case("https"));
    let http = uri
        .scheme_str()
        .is_some_and(|s| s.eq_ignore_ascii_case("http"));
    let parsed = url::Url::parse(value).map_err(|_| "Lien externe invalide.")?;
    let canonical = parsed
        .as_str()
        .split('#')
        .next()
        .ok_or("Lien externe invalide.")?;
    let local_domain = parsed.domain().is_some_and(|host| {
        let host = host.strip_suffix('.').unwrap_or(host);
        host == "localhost" || host.ends_with(".localhost") || host.ends_with(".local")
    });
    if !(https || http)
        || uri.authority().is_none_or(|a| a.as_str().contains('@'))
        || uri.host().is_none_or(str::is_empty)
        || !parsed.username().is_empty()
        || parsed.password().is_some()
        || !matches!(
            (https, uri.port_u16()),
            (_, None) | (true, Some(443)) | (false, Some(80))
        )
        || (http && (local_domain || crate::podcast::feed_address(canonical).is_err()))
    {
        return Err("Seuls les liens HTTP/HTTPS sans identifiants peuvent être ouverts.".into());
    }
    Ok(value)
}
fn browser_command(url: impl AsRef<std::ffi::OsStr>) -> Result<Command, String> {
    #[cfg(target_os = "macos")]
    {
        let mut command = Command::new("/usr/bin/open");
        command.arg("--").arg(url);
        Ok(command)
    }
    #[cfg(target_os = "linux")]
    {
        let mut command = Command::new("/usr/bin/xdg-open");
        command.arg(url);
        Ok(command)
    }
    #[cfg(target_os = "windows")]
    {
        let system = std::env::var_os("SystemRoot").ok_or("Navigateur système indisponible.")?;
        let mut command =
            Command::new(std::path::PathBuf::from(system).join("System32/rundll32.exe"));
        command.arg("url.dll,FileProtocolHandler").arg(url);
        Ok(command)
    }
    #[cfg(not(any(target_os = "macos", target_os = "linux", target_os = "windows")))]
    {
        let _ = url;
        Err("Navigateur système indisponible.".into())
    }
}
/// Dispatch a user-activated source URL with fixed OS helpers and separate argv, never command interpretation.
/// A long-running browser handler is reaped independently; success means OS handoff, not verified page load.
pub fn open_browser(url: &str) -> Result<(), String> {
    handoff(
        browser_command(browser_url(url)?)?,
        "Impossible d’ouvrir le navigateur système.",
    )
}
/// Only the native cache publisher calls this; arbitrary webview paths never reach this function.
pub(crate) fn open_pdf(path: &std::path::Path) -> Result<(), String> {
    let metadata = std::fs::symlink_metadata(path).map_err(|_| "Livret local inaccessible.")?;
    if !path.is_absolute()
        || path.extension().is_none_or(|ext| ext != "pdf")
        || !metadata.is_file()
        || metadata.file_type().is_symlink()
    {
        return Err("Livret local invalide.".into());
    }
    handoff(
        browser_command(path.as_os_str())?,
        "Impossible d’ouvrir le lecteur PDF du système.",
    )
}
pub(crate) fn handoff(mut command: Command, failure: &'static str) -> Result<(), String> {
    let mut child = command
        .stdin(Stdio::null())
        .stdout(Stdio::null())
        .stderr(Stdio::null())
        .spawn()
        .map_err(|_| "Impossible d’ouvrir le navigateur système.")?;
    let deadline = Instant::now() + Duration::from_millis(500);
    loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|_| "Impossible d’ouvrir le navigateur système.")?
        {
            return if status.success() {
                Ok(())
            } else {
                Err(failure.into())
            };
        }
        if Instant::now() >= deadline {
            std::thread::spawn(move || {
                let _ = child.wait();
            });
            return Ok(());
        }
        std::thread::sleep(Duration::from_millis(10));
    }
}
#[cfg(test)]
#[path = "external_links_tests.rs"]
mod tests;

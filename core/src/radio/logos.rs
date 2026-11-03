//! Public station metadata supplies a primary logo and one same-homepage favicon fallback.
use super::*;

pub(super) fn candidates(row: &Value) -> Vec<String> {
    let mut addresses: Vec<String> = logo_address(&row["favicon"]).into_iter().collect();
    if let Some(home) = logo_address(&row["homepage"])
        && let Ok(mut url) = url::Url::parse(&home)
    {
        url.set_path("/favicon.ico");
        url.set_query(None);
        let fallback = url.to_string();
        if !addresses.contains(&fallback) {
            addresses.push(fallback);
        }
    }
    addresses
}
fn passive_image(bytes: &[u8]) -> bool {
    bytes.len() >= 8
        && (bytes.starts_with(b"\x89PNG\r\n\x1a\n")
            || bytes.starts_with(b"\xff\xd8\xff")
            || bytes.starts_with(b"GIF87a")
            || bytes.starts_with(b"GIF89a")
            || (bytes.starts_with(b"RIFF") && bytes.get(8..12) == Some(b"WEBP"))
            || bytes.starts_with(&[0, 0, 1, 0]))
}
pub(super) fn read_candidates(
    addresses: &[String],
    mut read: impl FnMut(&str) -> Result<Vec<u8>, String>,
) -> Result<Vec<u8>, String> {
    for address in addresses {
        if let Ok(bytes) = read(address)
            && bytes.len() <= 256 * 1024
            && passive_image(&bytes)
        {
            return Ok(bytes);
        }
    }
    Err("Logo radio indisponible.".into())
}
impl Directory {
    /// Resolve public image candidates by station UUID, never an arbitrary caller URL.
    /// Each redirect is checked by PublicResolver; both candidates share one eight-second image budget.
    pub fn image(&mut self, uuid: &str) -> Result<Vec<u8>, String> {
        if !valid_uuid(uuid) {
            return Err("Identité radio invalide.".into());
        }
        if !self.logo_urls.contains_key(uuid) {
            let started = Instant::now();
            let hosts = self.candidates(started)?;
            let path = format!("/json/stations/byuuid/{uuid}");
            let rows = retry_mirrors(&hosts, false, |host| {
                self.read(started, host, &path, &[]).and_then(station_page)
            })?;
            let selected = Value::Array(
                rows.as_array()
                    .into_iter()
                    .flatten()
                    .filter(|row| row["stationuuid"] == uuid)
                    .cloned()
                    .collect(),
            );
            self.remember_logos(&selected);
        }
        let addresses = self.logo_urls.get(uuid).ok_or("Logo radio indisponible.")?;
        let started = Instant::now();
        read_candidates(addresses, |address| {
            let remaining = Duration::from_secs(8)
                .checked_sub(started.elapsed())
                .filter(|value| !value.is_zero())
                .ok_or("Délai du logo radio dépassé.")?;
            let mut response = self
                .agent
                .get(address)
                .config()
                .timeout_global(Some(remaining))
                .max_redirects(3)
                .build()
                .header("User-Agent", concat!("Phemios/", env!("CARGO_PKG_VERSION")))
                .header(
                    "Accept",
                    "image/png,image/jpeg,image/webp,image/gif,image/x-icon",
                )
                .call()
                .map_err(|_| "Logo radio indisponible.")?;
            response
                .body_mut()
                .with_config()
                .limit(256 * 1024)
                .read_to_vec()
                .map_err(|_| "Logo radio trop grand ou interrompu.".into())
        })
    }
}

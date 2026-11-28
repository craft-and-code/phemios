//! Account-private subscription URLs remain native; callers receive only names and selected ICS text.
use crate::{federation::Source, network::Client, private_documents};
use serde_json::{Value, json};
use std::path::PathBuf;
/// Selected subscriptions use the existing protected, exact-owner private document store.
pub struct Store {
    document: private_documents::Store,
}
fn address(raw: &str) -> Result<String, String> {
    let raw = raw
        .strip_prefix("webcal://")
        .map_or_else(|| raw.to_string(), |tail| format!("https://{tail}"));
    let uri = crate::podcast::feed_address(&raw).map_err(|_| "Lien ICS HTTPS public invalide.")?;
    if uri.scheme_str() != Some("https") {
        return Err("Lien ICS HTTPS public invalide.".into());
    }
    Ok(uri.to_string())
}
impl Store {
    /// Bind the existing protected storage to an app-owned directory.
    pub fn new(root: PathBuf) -> Self {
        Self {
            document: private_documents::Store::new(root, private_documents::Kind::Calendars),
        }
    }
    /// Encrypt private feed URLs using the native OS-key envelope.
    pub fn with_secret_storage(
        mut self,
        storage: std::sync::Arc<crate::secret_storage::Codec>,
    ) -> Self {
        self.document = self.document.with_secret_storage(storage);
        self
    }
    fn read(&self, source: Source, client: &Client) -> Result<Value, String> {
        let owner = private_documents::owner(source, client)?;
        let value = self
            .document
            .read(&owner)?
            .unwrap_or_else(|| json!({"next_id":1,"sources":[]}));
        let sources = value["sources"]
            .as_array()
            .filter(|rows| rows.len() <= 8)
            .ok_or("Abonnements ICS invalides.")?;
        let mut ids = std::collections::BTreeSet::new();
        let next = value["next_id"]
            .as_u64()
            .filter(|n| *n > 0 && *n <= 9007199254740991)
            .ok_or("Abonnements ICS invalides.")?;
        for row in sources {
            let id = row["id"]
                .as_u64()
                .filter(|id| *id > 0 && *id < next)
                .ok_or("Abonnements ICS invalides.")?;
            if !ids.insert(id)
                || row["name"].as_str().is_none_or(|v| {
                    v.trim().is_empty() || v.len() > 120 || v.chars().any(char::is_control)
                })
                || row["url"].as_str().is_none_or(|url| address(url).is_err())
            {
                return Err("Abonnements ICS invalides.".into());
            }
        }
        Ok(value)
    }
    /// Return non-secret labels only for the exact authenticated native owner.
    pub fn list(&self, source: Source, client: &Client) -> Result<Value, String> {
        let value = self.read(source, client)?;
        Ok(Value::Array(
            value["sources"]
                .as_array()
                .ok_or("Abonnements ICS invalides.")?
                .iter()
                .map(|row| json!({"id":row["id"],"name":row["name"]}))
                .collect(),
        ))
    }
    /// Add or remove one explicit subscription while preserving other private selections.
    pub fn change(
        &self,
        source: Source,
        client: &Client,
        id: Option<u64>,
        name: &str,
        url: &str,
    ) -> Result<Value, String> {
        if !matches!(
            client.account()["account"]["role"].as_str(),
            Some("user" | "admin")
        ) {
            return Err("Compte en lecture seule.".into());
        }
        let owner = private_documents::owner(source, client)?;
        let mut value = self.read(source, client)?;
        if let Some(id) = id {
            value["sources"]
                .as_array_mut()
                .ok_or("Abonnements ICS invalides.")?
                .retain(|row| row["id"] != id);
        } else {
            let url = address(url)?;
            let name = name.trim();
            if name.is_empty() || name.len() > 120 || name.chars().any(char::is_control) {
                return Err("Nom de calendrier invalide.".into());
            }
            let next = value["next_id"]
                .as_u64()
                .filter(|n| *n < 9007199254740991)
                .ok_or("Limite des calendriers atteinte.")?;
            let sources = value["sources"]
                .as_array_mut()
                .ok_or("Abonnements ICS invalides.")?;
            if sources.len() >= 8 {
                return Err("Huit calendriers maximum.".into());
            }
            if sources.iter().any(|row| row["url"] == url) {
                return Err("Ce calendrier est déjà abonné.".into());
            }
            sources.push(json!({"id":next,"name":name,"url":url}));
            value["next_id"] = json!(next + 1);
        }
        self.document.write(&owner, value)?;
        self.list(source, client)
    }
    /// Resolve a retained selector privately; the webview never receives this URL.
    pub fn selected_url(&self, source: Source, client: &Client, id: u64) -> Result<String, String> {
        let value = self.read(source, client)?;
        let row = value["sources"]
            .as_array()
            .and_then(|rows| rows.iter().find(|row| row["id"] == id))
            .ok_or("Calendrier indisponible.")?;
        address(row["url"].as_str().ok_or("Calendrier indisponible.")?)
    }
}
/// Selected public HTTPS only: no account headers, proxies, redirects or remote resource expansion.
pub fn read_feed(url: &str) -> Result<String, String> {
    use ureq::unversioned::transport::DefaultConnector;
    let url = address(url)?;
    let config = ureq::Agent::config_builder()
        .timeout_global(Some(std::time::Duration::from_secs(15)))
        .max_redirects(0)
        .proxy(None)
        .build();
    let agent = ureq::Agent::with_parts(
        config,
        DefaultConnector::default(),
        crate::podcast::PublicResolver,
    );
    let mut response = agent
        .get(&url)
        .header("Accept", "text/calendar")
        .header(
            "User-Agent",
            concat!(
                "Phemios/",
                env!("CARGO_PKG_VERSION"),
                " (Calendar subscription)"
            ),
        )
        .call()
        .map_err(|_| "Abonnement ICS inaccessible. Vérifiez le lien direct HTTPS.")?;
    if response.status() != ureq::http::StatusCode::OK {
        return Err("Abonnement ICS inaccessible.".into());
    }
    let bytes = response
        .body_mut()
        .with_config()
        .limit(4 * 1024 * 1024)
        .read_to_vec()
        .map_err(|_| "Calendrier trop volumineux ou interrompu.")?;
    String::from_utf8(bytes).map_err(|_| "Le calendrier doit utiliser UTF-8.".into())
}
#[cfg(test)]
#[path = "calendar_tests.rs"]
mod tests;

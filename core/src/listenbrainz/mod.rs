//! Opt-in, account-private delivery of confirmed catalogue listens to ListenBrainz.
mod collect;
mod http;
mod model;
use crate::{federation::Source, network::Client, private_documents};
pub use model::{Change, Document};
use serde_json::{Value, json};
use std::path::PathBuf;

/// Private credential/outbox storage and one rate-limited provider, kept off audio threads.
pub struct Store {
    document: private_documents::Store,
    provider: http::Provider,
}
impl Store {
    /// Use an application-owned directory; no path comes from the WebView.
    pub fn new(root: PathBuf) -> Self {
        Self {
            document: private_documents::Store::new(root, private_documents::Kind::ListenBrainz),
            provider: Default::default(),
        }
    }
    /// Bind the native OS-key envelope for retained tokens and migrate readable legacy data.
    pub fn with_secret_storage(
        mut self,
        storage: std::sync::Arc<crate::secret_storage::Codec>,
    ) -> Self {
        self.document = self.document.with_secret_storage(storage);
        self
    }
    fn load(&self, source: Source, client: &Client) -> Result<Document, String> {
        let owner = private_documents::owner(source, client)?;
        let Some(value) = self.document.read(&owner)? else {
            return Ok(Document::default());
        };
        if value.as_object().is_none_or(|o| o.len() != 4) {
            return Err(
                "Configuration ListenBrainz non prise en charge ; elle est conservée.".into(),
            );
        }
        let document: Document = serde_json::from_value(value["listenbrainz"].clone())
            .map_err(|_| "Configuration ListenBrainz illisible ; elle est conservée.")?;
        document.validate()?;
        Ok(document)
    }
    /// Publish only inside the host's current-session private-write admission.
    pub fn publish(
        &self,
        source: Source,
        client: &Client,
        document: &Document,
    ) -> Result<(), String> {
        document.validate()?;
        self.document.write(
            &private_documents::owner(source, client)?,
            json!({"listenbrainz":document}),
        )
    }
    /// Execute one bounded operation. The host admits each request and each atomic private write.
    pub fn execute(
        &mut self,
        source: Source,
        client: &Client,
        change: Change,
        now: u64,
        current: impl Fn() -> Result<(), String>,
        commit: impl Fn(&Store, &Document) -> Result<(), String>,
    ) -> Result<Value, String> {
        current()?;
        let mut document = self.load(source, client)?;
        if matches!(change, Change::Read) {
            current()?;
            return Ok(document.status());
        }
        if !matches!(
            client.account()["account"]["role"].as_str(),
            Some("user" | "admin")
        ) {
            return Err("Compte en lecture seule.".into());
        }
        match change {
            Change::Read => {}
            Change::SaveToken { token } => {
                let token = token.trim();
                if document.token.is_some() {
                    return Err("Supprimez d’abord le jeton ListenBrainz enregistré.".into());
                }
                if !model::valid_token(token) {
                    return Err("Jeton personnel ListenBrainz invalide.".into());
                }
                let reply = self
                    .provider
                    .request(token, None, &current)
                    .map_err(|e| e.message)?;
                let username = model::text(&reply["user_name"])
                    .filter(|_| reply["valid"] == true)
                    .ok_or("Jeton personnel ListenBrainz invalide.")?;
                document = Document {
                    token: Some(token.into()),
                    username: Some(username.into()),
                    ..Default::default()
                };
                commit(self, &document)?;
            }
            Change::SetEnabled { enabled } => {
                if enabled && document.token.is_none() {
                    return Err("Enregistrez d’abord votre jeton ListenBrainz.".into());
                }
                if enabled && !collect::sharing_allowed(client, &current)? {
                    return Err("ListenBrainz est suspendu tant que le compte masque des artistes, albums ou pistes.".into());
                }
                if enabled && !document.enabled {
                    // Existing visits, including an in-progress visit, are never retroactively uploaded.
                    let history = collect::history(client, &current)?;
                    for row in history["items"].as_array().into_iter().flatten() {
                        if let Some(id) = model::key(row) {
                            document.remember(id);
                        }
                    }
                    document.since = now;
                }
                document.enabled = enabled;
                document.retry_at = 0;
                document.error = None;
                commit(self, &document)?;
            }
            Change::Remove => {
                document = Document::default();
                commit(self, &document)?;
            }
            Change::Sync => {
                if !document.enabled {
                    current()?;
                    return Ok(document.status());
                }
                if !collect::sharing_allowed(client, &current)? {
                    document.error=Some("ListenBrainz est suspendu tant que le compte masque des artistes, albums ou pistes.".into());
                    document.retry_at = now.saturating_add(300);
                    commit(self, &document)?;
                    current()?;
                    return Ok(document.status());
                }
                let history = collect::history(client, &current)?;
                if collect::collect(&mut document, &history, client, now, &current)? {
                    commit(self, &document)?;
                }
                if document.pending.is_empty() || now < document.retry_at {
                    current()?;
                    return Ok(document.status());
                }
                if !collect::sharing_allowed(client, &current)? {
                    document.error=Some("ListenBrainz est suspendu tant que le compte masque des artistes, albums ou pistes.".into());
                    document.retry_at = now.saturating_add(300);
                    commit(self, &document)?;
                    return Ok(document.status());
                }
                let count = document.pending.len().min(100);
                let payload = json!({"listen_type":"import","payload":document.pending.iter().take(count).map(|row|&row.payload).collect::<Vec<_>>()});
                let token = document
                    .token
                    .as_deref()
                    .ok_or("Jeton ListenBrainz absent.")?;
                match self.provider.request(token, Some(&payload), &current) {
                    Ok(_) => {
                        let sent: Vec<_> = document.pending.drain(..count).collect();
                        for row in sent {
                            document.remember(row.key);
                        }
                        document.sent = document
                            .sent
                            .saturating_add(count as u64)
                            .min(9007199254740991);
                        document.last_sent_at = Some(now);
                        document.retry_at = 0;
                        document.error = None;
                    }
                    Err(fault) => {
                        document.error = Some(fault.message);
                        document.retry_at = now.saturating_add(fault.retry);
                    }
                }
                commit(self, &document)?;
            }
        }
        current()?;
        Ok(document.status())
    }
}
#[cfg(test)]
#[path = "listenbrainz_tests.rs"]
mod tests;

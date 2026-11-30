//! Bounded account-owned AirPlay pairing storage, sealed by the existing native vault.
use crate::{federation::Source, network::Client, private_documents, secret_storage::Codec};
use base64::{Engine as _, engine::general_purpose::STANDARD};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::{path::PathBuf, sync::Arc};
#[derive(Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Entry {
    identity: String,
    document: String,
}
/// Application-owned encrypted pairing documents, independent of protocol/network operations.
pub struct Store {
    document: private_documents::Store,
    codec: Arc<Codec>,
}
impl Store {
    /// Bind an OS-vault codec without reading a key or creating any file.
    pub fn new(root: PathBuf, codec: Arc<Codec>) -> Self {
        Self {
            document: private_documents::Store::new(root, private_documents::Kind::AirPlay)
                .with_secret_storage(codec.clone()),
            codec,
        }
    }
    /// Unlock the OS vault outside audio/session publication locks, after explicit user pairing.
    pub fn prepare_write(&self) -> Result<(), String> {
        self.codec.prepare_write()
    }
    fn owner(source: Source, client: &Client) -> Result<Value, String> {
        if !matches!(
            client.account()["account"]["role"].as_str(),
            Some("user" | "admin")
        ) {
            return Err("Connectez-vous à votre compte pour associer un récepteur AirPlay.".into());
        }
        private_documents::owner(source, client)
    }
    fn entries(&self, owner: &Value) -> Result<Vec<Entry>, String> {
        let Some(value) = self.document.read(owner)? else {
            return Ok(Vec::new());
        };
        if value.as_object().is_none_or(|v| v.len() != 4) {
            return Err("Clés AirPlay illisibles ; les données sont conservées.".into());
        }
        let entries: Vec<Entry> = serde_json::from_value(value["pairings"].clone())
            .map_err(|_| "Clés AirPlay illisibles ; les données sont conservées.")?;
        let mut seen = std::collections::BTreeSet::new();
        if entries.len() > 32
            || entries.iter().any(|e| {
                !valid_identity(&e.identity)
                    || !seen.insert(&e.identity)
                    || e.document.len() > 5500
                    || STANDARD
                        .decode(&e.document)
                        .map_or(true, |b| b.len() > 4096)
            })
        {
            return Err("Clés AirPlay invalides ; les données sont conservées.".into());
        }
        Ok(entries)
    }
    /// Read only this authenticated owner's exact receiver document; plaintext stores are refused.
    pub fn get(
        &self,
        source: Source,
        client: &Client,
        identity: &str,
    ) -> Result<Option<Vec<u8>>, String> {
        if !valid_identity(identity) {
            return Err("Identité AirPlay invalide.".into());
        }
        let entries = self.entries(&Self::owner(source, client)?)?;
        entries
            .into_iter()
            .find(|e| e.identity == identity)
            .map(|e| {
                STANDARD
                    .decode(e.document)
                    .map_err(|_| "Clés AirPlay invalides.".into())
            })
            .transpose()
    }
    /// Publish only inside the host's exact-current-session admission, after prepare_write.
    pub fn set(
        &self,
        source: Source,
        client: &Client,
        identity: &str,
        bytes: &[u8],
    ) -> Result<(), String> {
        self.set_admitted(source, client, identity, bytes, |publish| publish())
    }
    /// Prepare encrypted IO first; the host protects only the final rename with its session guard.
    pub fn set_admitted(
        &self,
        source: Source,
        client: &Client,
        identity: &str,
        bytes: &[u8],
        admit: impl FnOnce(&dyn Fn() -> Result<(), String>) -> Result<(), String>,
    ) -> Result<(), String> {
        if !valid_identity(identity) || bytes.is_empty() || bytes.len() > 4096 {
            return Err("Clés AirPlay invalides.".into());
        }
        let owner = Self::owner(source, client)?;
        let mut entries = self.entries(&owner)?;
        if let Some(entry) = entries.iter_mut().find(|e| e.identity == identity) {
            entry.document = STANDARD.encode(bytes);
        } else {
            if entries.len() >= 32 {
                return Err("Limite de récepteurs AirPlay atteinte.".into());
            }
            entries.push(Entry {
                identity: identity.into(),
                document: STANDARD.encode(bytes),
            });
        }
        self.document
            .write_admitted(&owner, json!({"pairings":entries}), admit)
    }
    /// Forget only the selected owner's local pairing; never alter another receiver or OS route.
    pub fn forget(&self, source: Source, client: &Client, identity: &str) -> Result<(), String> {
        self.forget_admitted(source, client, identity, |publish| publish())
    }
    /// Retire a pairing only while the host's exact owner/selection still authorizes publication.
    pub fn forget_admitted(
        &self,
        source: Source,
        client: &Client,
        identity: &str,
        admit: impl FnOnce(&dyn Fn() -> Result<(), String>) -> Result<(), String>,
    ) -> Result<(), String> {
        if !valid_identity(identity) {
            return Err("Identité AirPlay invalide.".into());
        }
        let owner = Self::owner(source, client)?;
        let mut entries = self.entries(&owner)?;
        entries.retain(|e| e.identity != identity);
        self.document
            .write_admitted(&owner, json!({"pairings":entries}), admit)
    }
}
fn valid_identity(identity: &str) -> bool {
    !identity.is_empty() && identity.len() <= 255 && !identity.chars().any(char::is_control)
}
#[cfg(test)]
#[path = "airplay_store_tests.rs"]
mod tests;

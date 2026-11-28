//! Native-only bounded documents: credentials and retained file bytes never enter the WebView.
use crate::{federation::Source, network::Client};
use serde_json::{Value, json};
use std::time::{Duration, Instant};
/// Maximum original document size; JSON transport has a separate escaped-envelope bound.
pub const MAX_DOCUMENT: usize = 64 * 1024 * 1024;
const ROUTE: &str = "/api/admin/v1/library-tools/documents";
/// Narrow document formats understood by Aède; never an arbitrary URL, path or shell command.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Kind {
    /// Authenticated account-only backup.
    Account,
    /// Complete installation backup.
    Backup,
    /// Structural catalogue JSON.
    Catalog,
    /// Attributed catalogue graph.
    Graph,
    /// Raw per-album CSV.
    Albums,
    /// Raw per-track CSV.
    Tracks,
    /// All retained source evidence.
    Sources,
    /// Portable human decisions.
    Rules,
    /// Keyed blank manual facts.
    SourceTemplate,
}
impl Kind {
    /// Validate the explicit UI vocabulary.
    pub fn parse(value: &str) -> Result<Self, String> {
        Ok(match value {
            "account" => Self::Account,
            "backup" => Self::Backup,
            "catalog" => Self::Catalog,
            "graph" => Self::Graph,
            "albums" => Self::Albums,
            "tracks" => Self::Tracks,
            "sources" => Self::Sources,
            "rules" => Self::Rules,
            "source_template" => Self::SourceTemplate,
            _ => return Err("Format de document Aède invalide.".into()),
        })
    }
    /// Stable wire name.
    pub fn name(self) -> &'static str {
        match self {
            Self::Account => "account",
            Self::Backup => "backup",
            Self::Catalog => "catalog",
            Self::Graph => "graph",
            Self::Albums => "albums",
            Self::Tracks => "tracks",
            Self::Sources => "sources",
            Self::Rules => "rules",
            Self::SourceTemplate => "source_template",
        }
    }
    /// Fixed proposed filename, never taken from untrusted server content.
    pub fn filename(self) -> &'static str {
        match self {
            Self::Account => "aede-account.json",
            Self::Backup => "aede-backup.aede",
            Self::Catalog => "aede-catalog.json",
            Self::Graph => "aede-graph.json",
            Self::Albums => "aede-albums.csv",
            Self::Tracks => "aede-tracks.csv",
            Self::Sources => "aede-sources.json",
            Self::Rules => "aede-rules.json",
            Self::SourceTemplate => "aede-manual-sources.json",
        }
    }
    fn route(self) -> &'static str {
        if self == Self::Account {
            "/api/me/v1/backup"
        } else {
            ROUTE
        }
    }
    fn importable(self) -> bool {
        matches!(
            self,
            Self::Account | Self::Backup | Self::Sources | Self::Rules
        )
    }
}
struct Staged {
    ticket: u64,
    source: Source,
    owner: String,
    kind: Kind,
    document: String,
    revision: String,
    document_revision: String,
    created: Instant,
}
/// One process-owned immutable preview. A different source/login can neither inspect nor apply its document.
#[derive(Default)]
pub struct Store {
    next: u64,
    staged: Option<Staged>,
}
fn valid_stamp(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|s| s.len() == 16 && s.bytes().all(|b| b.is_ascii_hexdigit()))
}
fn checked_summary(value: &Value) -> Result<Value, String> {
    let row = value.as_object().ok_or("Aperçu Aède invalide.")?;
    if row.len() > 16
        || row.iter().any(|(key, value)| {
            ![
                "annotations",
                "playlists",
                "collections",
                "physical_items",
                "photos",
                "catalog",
                "conclusions",
                "personal",
                "sources",
                "accounts",
                "parental",
                "integrity",
                "made_at",
                "managed_principal_preserved",
                "records",
                "added",
                "updated",
                "kept",
                "decisions",
                "source_changes",
                "scan_required",
            ]
            .contains(&key.as_str())
                || !(value.as_bool().is_some()
                    || value.as_u64().is_some()
                    || value.as_str().is_some_and(|s| {
                        ["replace", "preserve", "unreadable_preserved"].contains(&s)
                    }))
        })
    {
        return Err("Aperçu Aède invalide.".into());
    }
    Ok(value.clone())
}
/// Export through the existing authenticated transport, without returning document bytes to JavaScript.
pub fn export(
    client: &Client,
    kind: Kind,
    current: impl Fn() -> Result<(), String>,
) -> Result<String, String> {
    let raw = client.request_admitted(
        "GET",
        kind.route(),
        &[("kind", kind.name())],
        None,
        &current,
    )?;
    current()?;
    let text = raw["document"]
        .as_str()
        .filter(|s| s.len() <= MAX_DOCUMENT)
        .ok_or("Export Aède invalide ou trop volumineux.")?;
    if raw["filename"] != kind.filename() {
        return Err("Nom de document Aède invalide.".into());
    }
    Ok(text.into())
}
impl Store {
    /// Retire the previous preview before a new chosen document is read.
    pub fn clear(&mut self) {
        self.staged = None;
    }
    /// Cancel only the exact source/login preview; a late cancellation cannot retire another document.
    pub fn cancel(&mut self, source: Source, owner: &str, ticket: u64) {
        if self
            .staged
            .as_ref()
            .is_some_and(|s| s.source == source && s.owner == owner && s.ticket == ticket)
        {
            self.clear();
        }
    }
    /// Request a no-write preview and retain the exact immutable text for later confirmation.
    pub fn stage(
        &mut self,
        client: &Client,
        source: Source,
        owner: &str,
        kind: Kind,
        document: String,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Value, String> {
        self.clear();
        current()?;
        if !kind.importable() || document.len() > MAX_DOCUMENT {
            return Err("Document invalide ou trop volumineux (64 Mio maximum).".into());
        }
        let raw=client.request_admitted("POST",kind.route(),&[],Some(&json!({"kind":kind.name(),"document":document,"apply":false,"preserve_local_admin":kind==Kind::Backup && source==Source::Local && client.account()["account"]["id"]=="local"})),&current)?;
        current()?;
        if raw["applied"] != false
            || !valid_stamp(&raw["revision"])
            || !valid_stamp(&raw["document_revision"])
        {
            return Err("Aperçu Aède invalide.".into());
        }
        let summary = checked_summary(&raw["summary"])?;
        self.next = self
            .next
            .checked_add(1)
            .ok_or("Trop de documents préparés.")?;
        self.staged = Some(Staged {
            ticket: self.next,
            source,
            owner: owner.into(),
            kind,
            document,
            revision: raw["revision"].as_str().ok_or("Aperçu invalide.")?.into(),
            document_revision: raw["document_revision"]
                .as_str()
                .ok_or("Aperçu invalide.")?
                .into(),
            created: Instant::now(),
        });
        Ok(json!({"ticket":self.next,"kind":kind.name(),"summary":summary}))
    }
    /// Consume consent exactly once. Failed/ambiguous writes require another explicit preview.
    pub fn apply(
        &mut self,
        client: &Client,
        source: Source,
        owner: &str,
        ticket: u64,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Value, String> {
        current()?;
        let stage = self
            .staged
            .as_ref()
            .filter(|s| {
                s.source == source
                    && s.owner == owner
                    && s.ticket == ticket
                    && s.created.elapsed() < Duration::from_secs(15 * 60)
            })
            .ok_or("Aperçu expiré ou connexion remplacée. Ouvrez de nouveau le document.")?;
        let request = json!({"kind":stage.kind.name(),"document":stage.document,"apply":true,"revision":stage.revision,"document_revision":stage.document_revision,"preserve_local_admin":stage.kind==Kind::Backup && source==Source::Local && client.account()["account"]["id"]=="local"});
        let route = stage.kind.route();
        self.clear();
        let raw = client.request_admitted("POST", route, &[], Some(&request), &current)?;
        current()?;
        if raw["applied"] != true || !raw["reconnect_required"].is_boolean() {
            return Err(
                "Restauration non confirmée. Vérifiez le diagnostic Aède avant un nouvel essai."
                    .into(),
            );
        }
        Ok(
            json!({"applied":true,"reconnect_required":raw["reconnect_required"],"summary":checked_summary(&raw["summary"])?}),
        )
    }
}

#[cfg(test)]
#[path = "library_documents_tests.rs"]
mod tests;

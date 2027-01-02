//! Account-scoped optical choices. Only opaque IDs and display facts cross IPC.
use super::{Kind, Source, SourceKind, Volume, selection_token};
use serde_json::{Value, json};
#[derive(Clone)]
pub(super) struct Entry {
    pub id: String,
    pub name: String,
    pub kind: Kind,
    pub drive: Option<String>,
    pub source: Option<Source>,
    pub volume: Option<Volume>,
}
impl Entry {
    fn same(&self, other: &Self) -> bool {
        self.kind == other.kind
            && self.drive == other.drive
            && self.source.as_ref().map(Source::path) == other.source.as_ref().map(Source::path)
    }
    pub fn json(&self) -> Value {
        json!({"id":self.id,"name":self.name,"kind":self.kind,"drive":self.drive,"ready":self.source.is_some()})
    }
}
#[derive(Default)]
pub(super) struct Catalogue {
    owner: String,
    entries: Vec<Entry>,
}
fn device(value: &str) -> String {
    let value = value.strip_prefix("/dev/").unwrap_or(value);
    if let Some(value) = value
        .strip_prefix("rdisk")
        .or_else(|| value.strip_prefix("disk"))
    {
        return format!(
            "disk{}",
            value
                .chars()
                .take_while(char::is_ascii_digit)
                .collect::<String>()
        );
    }
    value
        .strip_prefix("\\\\.\\")
        .unwrap_or(value)
        .trim_end_matches('\\')
        .to_ascii_lowercase()
}
impl Catalogue {
    fn admit(&mut self, owner: &str) {
        if self.owner != owner {
            self.entries.clear();
            self.owner = owner.into();
        }
    }
    pub fn refresh(
        &mut self,
        owner: &str,
        drives: &[phemios_cd::Drive],
        mounted: Vec<(Source, Volume)>,
    ) -> Result<Value, String> {
        self.admit(owner);
        if drives.len() > 16 || mounted.len() > 16 {
            return Err("Trop de sources optiques.".into());
        }
        let mut mounted: Vec<_> = mounted.into_iter().map(Some).collect();
        let mut next = Vec::new();
        for drive in drives.iter().filter(|d| !d.image) {
            let index = drive.media_device().and_then(|id| {
                let matches: Vec<_> = mounted
                    .iter()
                    .enumerate()
                    .filter(|(_, row)| {
                        row.as_ref()
                            .and_then(|(_, volume)| volume.device_identity())
                            .is_some_and(|other| device(other) == device(id))
                    })
                    .map(|(index, _)| index)
                    .collect();
                (matches.len() == 1).then(|| matches[0])
            });
            let media = index.and_then(|index| mounted[index].take());
            let (source, volume) = media.map_or((None, None), |(s, v)| (Some(s), Some(v)));
            let name = source.as_ref().map_or_else(
                || drive.name.clone(),
                |s| format!("{} — {}", drive.name, s.name),
            );
            next.push(Entry {
                id: String::new(),
                name,
                kind: Kind::Disc,
                drive: Some(drive.id.clone()),
                source,
                volume,
            });
        }
        for (source, volume) in mounted.into_iter().flatten() {
            next.push(Entry {
                id: String::new(),
                name: source.name.clone(),
                kind: Kind::Disc,
                drive: None,
                source: Some(source),
                volume: Some(volume),
            });
        }
        for entry in &mut next {
            entry.id = self
                .entries
                .iter()
                .find(|old| old.same(entry))
                .map(|old| Ok(old.id.clone()))
                .unwrap_or_else(selection_token)?;
        }
        next.extend(
            self.entries
                .iter()
                .filter(|row| !matches!(row.kind, Kind::Disc))
                .cloned(),
        );
        self.entries = next;
        Ok(Value::Array(self.entries.iter().map(Entry::json).collect()))
    }
    pub fn remember(
        &mut self,
        owner: &str,
        source: Source,
        volume: Option<Volume>,
    ) -> Result<String, String> {
        self.admit(owner);
        let kind = match source.kind() {
            SourceKind::Disc => Kind::Disc,
            SourceKind::Iso => Kind::Iso,
            SourceKind::Folder => Kind::Folder,
            SourceKind::Bluray => Kind::Bluray,
        };
        if let Some(entry) = self.entries.iter().find(|row| {
            row.kind == kind
                && row
                    .source
                    .as_ref()
                    .is_some_and(|s| s.path() == source.path())
        }) {
            return Ok(entry.id.clone());
        }

        // Match CD's one retained image: choosing another file replaces only the previous file
        // choice of the same view. DVD and Blu-ray keep their own.
        if !matches!(kind, Kind::Disc) {
            let bluray = kind == Kind::Bluray;
            self.entries
                .retain(|row| row.kind == Kind::Disc || (row.kind == Kind::Bluray) != bluray);
        }
        if self.entries.len() >= 33 {
            return Err("Trop de sources optiques.".into());
        }
        let id = selection_token()?;
        self.entries.push(Entry {
            id: id.clone(),
            name: source.name.clone(),
            kind,
            drive: None,
            source: Some(source),
            volume,
        });
        Ok(id)
    }
    pub fn get(&self, owner: &str, id: &str) -> Result<Entry, String> {
        if self.owner != owner {
            return Err("La sélection du disque a changé.".into());
        }
        self.entries
            .iter()
            .find(|row| row.id == id)
            .cloned()
            .ok_or_else(|| "La sélection du disque a changé.".into())
    }
    pub fn forget(&mut self, owner: &str, path: &std::path::Path) {
        if self.owner == owner {
            self.entries
                .retain(|row| row.source.as_ref().is_none_or(|s| s.path() != path));
        }
    }
}
#[cfg(test)]
#[path = "dvd_sources_tests.rs"]
mod tests;

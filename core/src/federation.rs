//! Application-only reference namespaces preserve the engine's original identities.
use serde_json::Value;
/// An explicit catalog owner; remote and local identities never collide.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Source {
    /// App-owned embedded engine.
    Local,
    /// Explicitly connected remote engine.
    Server,
}
impl Source {
    /// Validate the narrow IPC source vocabulary.
    pub fn parse(value: &str) -> Result<Self, String> {
        match value {
            "local" => Ok(Self::Local),
            "server" => Ok(Self::Server),
            _ => Err("Origine de bibliothèque invalide.".into()),
        }
    }
    /// Stable non-secret owner marker.
    pub fn name(self) -> &'static str {
        match self {
            Self::Local => "local",
            Self::Server => "server",
        }
    }
}
fn entity_kind(kind: &str) -> bool {
    matches!(
        kind,
        "artist"
            | "release"
            | "track"
            | "recording"
            | "work"
            | "release_group"
            | "label"
            | "genre"
            | "radio"
            | "video"
    )
}
/// Qualify only an engine identity, preserving its entity kind.
pub fn qualify(reference: &str, source: Source) -> String {
    match reference.split_once(':') {
        Some((kind, suffix)) if entity_kind(kind) => {
            format!("{kind}:@phemios/{}/{suffix}", source.name())
        }
        _ => reference.into(),
    }
}
/// Unwrap an application identity. Legacy raw references belong to the remote server.
/// Only a marker immediately after the entity kind is structural; keys remain literal.
pub fn resolve(reference: &str) -> Result<(Source, String), String> {
    let Some((kind, key)) = reference.split_once(':') else {
        return Ok((Source::Server, reference.into()));
    };
    let Some(rest) = key.strip_prefix("@phemios/") else {
        return Ok((Source::Server, reference.into()));
    };
    let (source, suffix) = rest
        .split_once('/')
        .ok_or("Référence de bibliothèque invalide.")?;
    if suffix.is_empty() {
        return Err("Référence de bibliothèque invalide.".into());
    }
    Ok((Source::parse(source)?, format!("{kind}:{suffix}")))
}
fn identity_key(key: &str) -> bool {
    matches!(
        key,
        "items"
            | "omitted_references"
            | "archive_for"
            | "references"
            | "reference"
            | "digital_reference"
            | "artist_reference"
            | "album_artist"
            | "preferred"
            | "ref"
            | "release"
            | "track"
            | "artist"
            | "recording"
            | "release_group"
            | "work"
            | "label"
            | "labels"
            | "release_refs"
            | "cover_release"
            | "contributors"
            | "tracks"
            | "albums"
            | "releases"
            | "artists"
    )
}
/// Rewrite schema identity slots only; notes, tags, filenames and source claims remain exact.
pub fn map(value: &mut Value, source: Source, incoming: bool) -> Result<(), String> {
    fn walk(value: &mut Value, key: &str, source: Source, incoming: bool) -> Result<(), String> {
        match value {
            Value::Object(fields) => {
                // Physical observed artist/label text is not a catalogue reference. Only its explicit digital link is structural.
                if key == "item" && fields.contains_key("condition") && fields.contains_key("wear")
                {
                    if let Some(reference) = fields.get_mut("digital_reference") {
                        walk(reference, "digital_reference", source, incoming)?;
                    }
                    return Ok(());
                }
                // Aède rule documents retain the original identities of the selected engine.
                if key == "document"
                    && fields.get("root").and_then(|root| root["kind"].as_str()) == Some("browse")
                {
                    return Ok(());
                }
                for (key, value) in fields {
                    walk(value, key, source, incoming)?;
                }
            }
            Value::Array(rows) => {
                for row in rows {
                    walk(row, key, source, incoming)?;
                }
            }
            Value::String(text)
                if identity_key(key)
                    && text
                        .split_once(':')
                        .is_some_and(|(kind, _)| entity_kind(kind)) =>
            {
                map_identity(text, source, incoming)?;
            }
            _ => {}
        }
        Ok(())
    }
    walk(value, "", source, incoming)
}
#[cfg(test)]
#[path = "federation_tests.rs"]
mod tests;

/// Resolve and unwrap known request selectors before choosing a native client.
/// Track lyrics use `track`, while ordinary catalog routes use `ref`/`reference`.
pub fn request_origin(
    query: &mut std::collections::BTreeMap<String, String>,
    body: &mut Option<Value>,
    fallback: Source,
) -> Result<Source, String> {
    let hint = ["ref", "reference", "track"]
        .iter()
        .find_map(|key| query.get(*key).map(String::as_str))
        .or_else(|| {
            body.as_ref().and_then(|value| {
                ["release", "reference", "track"]
                    .iter()
                    .find_map(|key| value[*key].as_str())
            })
        });
    let origin = hint
        .map(resolve)
        .transpose()?
        .map_or(fallback, |value| value.0);
    for key in ["ref", "reference", "track", "artist", "edition", "label"] {
        if let Some(reference) = query.get_mut(key) {
            // Album browsing may use a literal artist name instead of an identity.
            if (key == "artist" && !reference.starts_with("artist:"))
                || (key == "label" && !reference.starts_with("label:"))
            {
                continue;
            }
            let (owner, raw) = resolve(reference)?;
            if owner != origin {
                return Err("Origines incompatibles.".into());
            }
            *reference = raw;
        }
    }
    if let Some(value) = body {
        map(value, origin, false)?;
    }
    Ok(origin)
}

fn map_identity(text: &mut String, source: Source, incoming: bool) -> Result<(), String> {
    if incoming {
        *text = qualify(text, source);
    } else {
        let (owner, raw) = resolve(text)?;
        if owner != source {
            return Err("Cette opération doit concerner une seule bibliothèque.".into());
        }
        *text = raw;
    }
    Ok(())
}
/// File-tag documents qualify only their explicit file/cover identities; editable text remains literal.
pub fn file_tags_map(value: &mut Value, source: Source, incoming: bool) -> Result<(), String> {
    if let Some(Value::String(reference)) = value.get_mut("reference") {
        map_identity(reference, source, incoming)?;
    }
    if let Some(Value::String(reference)) = value
        .get_mut("identification")
        .and_then(|v| v.get_mut("reference"))
    {
        map_identity(reference, source, incoming)?;
    }
    if let Some(references) = value.get_mut("references").and_then(Value::as_array_mut) {
        for reference in references {
            if let Value::String(text) = reference {
                map_identity(text, source, incoming)?;
            }
        }
    }
    for key in ["items", "changes", "errors"] {
        if let Some(rows) = value.get_mut(key).and_then(Value::as_array_mut) {
            for row in rows {
                if let Some(album) = row.get_mut("album") {
                    map(album, source, incoming)?;
                }
                for key in ["reference", "cover_reference"] {
                    if let Some(Value::String(text)) = row.get_mut(key) {
                        map_identity(text, source, incoming)?;
                    }
                }
            }
        }
    }
    Ok(())
}

/// Recovery endpoints carry exact identities in top-level from/to fields, never in source claims.
pub fn recovery_map(value: &mut Value, source: Source, incoming: bool) -> Result<(), String> {
    fn row(value: &mut Value, source: Source, incoming: bool) -> Result<(), String> {
        for key in ["from", "to"] {
            if let Some(text) = value.get(key).and_then(Value::as_str).map(str::to_owned) {
                let mut identity = text;
                map_identity(&mut identity, source, incoming)?;
                value[key] = Value::String(identity);
            }
        }
        Ok(())
    }
    row(value, source, incoming)?;
    if let Some(items) = value.get_mut("items").and_then(Value::as_array_mut) {
        for item in items {
            row(item, source, incoming)?;
        }
    }
    Ok(())
}
/// Unwrap only the recovery candidate selector; ordinary query semantics remain unchanged.
pub fn recovery_query(
    query: &mut std::collections::BTreeMap<String, String>,
    source: Source,
) -> Result<(), String> {
    if let Some(value) = query.get_mut("from") {
        map_identity(value, source, false)?;
    }
    Ok(())
}

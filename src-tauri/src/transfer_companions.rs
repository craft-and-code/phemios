//! Bounded companion identities from Aède's shared copy plan, never arbitrary local paths.
use super::Item;
use serde_json::Value;
use std::{collections::BTreeSet, path::PathBuf};
#[derive(Clone)]
pub(super) struct Companion {
    pub(super) id: String,
    pub(super) revision: String,
    pub(super) relative: PathBuf,
    pub(super) bytes: u64,
}
pub(super) fn attach(
    plan: &Value,
    items: &mut [Item],
    source: &str,
    prefix: Option<&str>,
    seen: &mut BTreeSet<(String, String)>,
    paths: &mut BTreeSet<Vec<String>>,
    bytes: &mut u64,
) -> Result<(), String> {
    let invalid = "Plan de fichiers associés invalide. Recréez l’aperçu.";
    let rows = plan["extras"]
        .as_array()
        .filter(|rows| rows.len() <= 2048)
        .ok_or(invalid)?;
    for row in rows {
        let id = row["id"]
            .as_str()
            .filter(|v| !v.is_empty() && v.len() <= 16384)
            .ok_or(invalid)?;
        let anchor = row["anchor"].as_str().ok_or(invalid)?;
        let item = items
            .iter_mut()
            .find(|item| item.reference == anchor)
            .ok_or(invalid)?;
        let revision = row["revision"]
            .as_str()
            .filter(|v| v.len() == 32 && v.bytes().all(|c| c.is_ascii_hexdigit()))
            .ok_or(invalid)?;
        let size = row["bytes"]
            .as_u64()
            .filter(|v| *v <= 1024 * 1024 * 1024)
            .ok_or(invalid)?;
        let parts = row["components"]
            .as_array()
            .filter(|v| v.len() <= 64)
            .ok_or(invalid)?
            .iter()
            .map(|v| v.as_str().map(str::to_owned).ok_or(invalid))
            .collect::<Result<Vec<_>, _>>()?;
        let (relative, mut key) = super::plan::output(row, &parts, false)?;
        let relative = if let Some(prefix) = prefix {
            key.insert(0, prefix.into());
            PathBuf::from(prefix).join(relative)
        } else {
            relative
        };
        let parent = item.relative.parent().ok_or(invalid)?;
        let tail = relative.strip_prefix(parent).map_err(|_| invalid)?;
        if !(1..=2).contains(&tail.components().count()) || relative == item.relative {
            return Err(invalid.into());
        }
        // Older Aède engines may still supply a playlist. Staging one original
        // would make the copy engine rewrite that playlist against one track.
        if relative.extension().is_some_and(|extension| {
            extension.eq_ignore_ascii_case("m3u") || extension.eq_ignore_ascii_case("m3u8")
        }) {
            continue;
        }
        if !seen.insert((source.into(), id.into())) {
            continue;
        }
        super::plan::admit(paths, key)?;
        *bytes = bytes.checked_add(size).ok_or(invalid)?;
        item.companions.push(Companion {
            id: id.into(),
            revision: revision.into(),
            relative,
            bytes: size,
        });
    }
    Ok(())
}

#[cfg(test)]
#[path = "transfer_companions_tests.rs"]
mod tests;

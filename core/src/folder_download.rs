//! Stream revision-bound library bytes through the existing protected download publisher.
use crate::network::Client;
use std::{
    io::{self, Cursor, Read},
    path::{Path, PathBuf},
};
const MAX_FILE: u64 = 1024 * 1024 * 1024;
struct Chunk {
    id: String,
    name: String,
    size: u64,
    revision: String,
    offset: u64,
    bytes: Vec<u8>,
    next_offset: Option<u64>,
}
fn fetch(
    client: &Client,
    id: &str,
    offset: u64,
    revision: Option<&str>,
    current: &dyn Fn() -> Result<(), String>,
) -> Result<Chunk, String> {
    current()?;
    let offset_text = offset.to_string();
    let mut query = vec![("id", id), ("offset", offset_text.as_str())];
    if let Some(revision) = revision {
        query.push(("revision", revision));
    }
    let value =
        client.request_admitted("GET", "/api/me/v1/folders/content", &query, None, current)?;
    let invalid = || "Bloc de fichier invalide.".to_string();
    let data = value["bytes"]
        .as_array()
        .filter(|v| v.len() <= 65536)
        .ok_or_else(invalid)?;
    let chunk = Chunk {
        id: value["id"].as_str().ok_or_else(invalid)?.into(),
        name: value["name"].as_str().ok_or_else(invalid)?.into(),
        revision: value["revision"].as_str().ok_or_else(invalid)?.into(),
        size: value["size"].as_u64().ok_or_else(invalid)?,
        offset: value["offset"].as_u64().ok_or_else(invalid)?,
        bytes: data
            .iter()
            .map(|v| {
                v.as_u64()
                    .and_then(|n| u8::try_from(n).ok())
                    .ok_or_else(invalid)
            })
            .collect::<Result<_, _>>()?,
        next_offset: if value.get("nextOffset").is_some_and(|v| v.is_null()) {
            None
        } else {
            Some(value["nextOffset"].as_u64().ok_or_else(invalid)?)
        },
    };
    let end = offset
        .checked_add(chunk.bytes.len() as u64)
        .ok_or("Bloc de fichier invalide.")?;
    if chunk.id != id
        || chunk.offset != offset
        || chunk.bytes.len() > 65536
        || chunk.size > MAX_FILE
        || chunk.name.is_empty()
        || chunk.name.len() > 4096
        || chunk.name.contains(['/', '\\'])
        || chunk.revision.len() != 32
        || !chunk.revision.bytes().all(|c| c.is_ascii_hexdigit())
        || revision.is_some_and(|r| r != chunk.revision)
        || end > chunk.size
        || (end < chunk.size && (chunk.next_offset != Some(end) || end == offset))
        || (end == chunk.size && chunk.next_offset.is_some())
    {
        return Err("Fichier modifié, invalide ou trop volumineux (1 Gio maximum).".into());
    }
    current()?;
    Ok(chunk)
}
struct Stream<'a> {
    client: &'a Client,
    id: &'a str,
    current: &'a dyn Fn() -> Result<(), String>,
    bytes: Cursor<Vec<u8>>,
    next: Option<u64>,
    revision: String,
    name: String,
    size: u64,
}
impl Read for Stream<'_> {
    fn read(&mut self, buffer: &mut [u8]) -> io::Result<usize> {
        if buffer.is_empty() {
            return Ok(0);
        }
        (self.current)().map_err(io::Error::other)?;
        if self.bytes.position() == self.bytes.get_ref().len() as u64 {
            if let Some(offset) = self.next {
                let part = fetch(
                    self.client,
                    self.id,
                    offset,
                    Some(&self.revision),
                    self.current,
                )
                .map_err(io::Error::other)?;
                if part.name != self.name || part.size != self.size {
                    return Err(io::Error::other("Le fichier a changé."));
                }
                self.next = part.next_offset;
                self.bytes = Cursor::new(part.bytes);
            } else {
                return Ok(0);
            }
        }
        self.bytes.read(buffer)
    }
}
/// Preserve original bytes, bound memory per chunk and admit the owner again before publication.
pub fn download(
    client: &Client,
    folder: &Path,
    id: &str,
    current: impl Fn() -> Result<(), String>,
    commit: impl FnOnce(&dyn Fn() -> Result<PathBuf, String>) -> Result<PathBuf, String>,
) -> Result<PathBuf, String> {
    let first = fetch(client, id, 0, None, &current)?;
    let name = Path::new(&first.name);
    let stem = name
        .file_stem()
        .and_then(|v| v.to_str())
        .ok_or("Nom de fichier invalide.")?;
    let extension = name
        .extension()
        .and_then(|v| v.to_str())
        .filter(|s| !s.is_empty() && s.len() <= 16 && s.bytes().all(|b| b.is_ascii_alphanumeric()))
        .unwrap_or("bin");
    let reader = Stream {
        client,
        id,
        current: &current,
        bytes: Cursor::new(first.bytes),
        next: first.next_offset,
        revision: first.revision,
        name: first.name.clone(),
        size: first.size,
    };
    crate::podcast_download::publish_scoped(
        folder,
        stem,
        extension,
        reader,
        Some(first.size),
        MAX_FILE,
        commit,
    )
}

/// Stream one pinned companion into a new file in the host's private staging tree.
/// The destination must already have a trusted parent; existing files are never replaced.
pub fn download_exact(
    client: &Client,
    id: &str,
    revision: &str,
    size: u64,
    path: &Path,
    current: &dyn Fn() -> Result<(), String>,
) -> Result<(), String> {
    let first = fetch(client, id, 0, Some(revision), current)?;
    if first.size != size {
        return Err("Le fichier associé a changé. Recréez l’aperçu.".into());
    }
    let mut reader = Stream {
        client,
        id,
        current,
        bytes: Cursor::new(first.bytes),
        next: first.next_offset,
        revision: first.revision,
        name: first.name,
        size: first.size,
    };
    let mut output = std::fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(path)
        .map_err(|e| e.to_string())?;
    let result = (|| {
        let copied = io::copy(&mut reader, &mut output).map_err(|e| e.to_string())?;
        if copied != size {
            return Err("Fichier associé incomplet.".into());
        }
        current()?;
        output.sync_all().map_err(|e| e.to_string())
    })();
    drop(output);
    if result.is_err() {
        let _ = std::fs::remove_file(path);
    }
    result
}

#[cfg(test)]
#[path = "folder_download_tests.rs"]
mod tests;

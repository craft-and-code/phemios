//! Read only the descriptor and stream header of modern Monkey's Audio images.
//! The format's APE_DESCRIPTOR/APE_HEADER sizes are extensible; no audio is decoded here.
use super::decoded::{self, INVALID};
use std::io::{Read, Seek, SeekFrom};

/// `None` delegates admission to the shared native reader for other layouts.
/// A recognized modern descriptor that is corrupt is an error, never a fallback.
pub(super) fn frames(input: &mut (impl Read + Seek), length: u64) -> Result<Option<u64>, String> {
    input.seek(SeekFrom::Start(0)).map_err(|_| INVALID)?;
    let mut prefix = [0; 8];
    input.read_exact(&mut prefix).map_err(|_| INVALID)?;
    let version = u16::from_le_bytes([prefix[4], prefix[5]]);
    if &prefix[..4] != b"MAC " || !(3980..5000).contains(&version) {
        return Ok(None);
    }
    let mut descriptor = [0; 44];
    input.read_exact(&mut descriptor).map_err(|_| INVALID)?;
    let descriptor_bytes = u64::from(word(&descriptor, 0));
    let header_bytes = u64::from(word(&descriptor, 4));
    let table_bytes = u64::from(word(&descriptor, 8));
    let original_header = u64::from(word(&descriptor, 12));
    let audio_bytes = u64::from(word(&descriptor, 16)) | (u64::from(word(&descriptor, 20)) << 32);
    let tail_bytes = u64::from(word(&descriptor, 24));
    let end = [
        header_bytes,
        table_bytes,
        original_header,
        audio_bytes,
        tail_bytes,
    ]
    .into_iter()
    .try_fold(descriptor_bytes, u64::checked_add)
    .ok_or(INVALID)?;
    if descriptor_bytes < 52
        || header_bytes < 24
        || end > length
        || audio_bytes == 0
        || !table_bytes.is_multiple_of(4)
    {
        return Err(INVALID.into());
    }
    input
        .seek(SeekFrom::Start(descriptor_bytes))
        .map_err(|_| INVALID)?;
    let mut header = [0; 24];
    input.read_exact(&mut header).map_err(|_| INVALID)?;
    let blocks = u64::from(word(&header, 4));
    let last = u64::from(word(&header, 8));
    let count = u64::from(word(&header, 12));
    if header[16..20] != [16, 0, 2, 0]
        || word(&header, 20) != 44100
        || blocks == 0
        || last == 0
        || last > blocks
        || count == 0
        || table_bytes < count * 4
    {
        return Err(INVALID.into());
    }
    let frames = (count - 1)
        .checked_mul(blocks)
        .and_then(|n| n.checked_add(last))
        .ok_or(INVALID)?;
    decoded::sectors(frames)?;
    Ok(Some(frames))
}
fn word(bytes: &[u8], offset: usize) -> u32 {
    u32::from_le_bytes([
        bytes[offset],
        bytes[offset + 1],
        bytes[offset + 2],
        bytes[offset + 3],
    ])
}

#[cfg(test)]
#[path = "ape_header_tests.rs"]
mod tests;

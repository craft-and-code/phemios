//! Private anonymous-pipe protocol. No account, bearer token, URL or device output enters the child.
use crate::{
    Command, Disc, Format, Snapshot,
    controls::{Presentation, Request},
};
use serde::{Deserialize, Serialize};
use std::{
    io::{BufRead, Read, Write},
    path::PathBuf,
};
/// Maximum encoded message, before JSON parsing/allocation.
pub const LIMIT: usize = 131_072;
/// Commands accepted only on the reader's inherited anonymous input pipe.
#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Input {
    /// First and only explicit local-source admission.
    Open {
        source: PathBuf,
        runtime: PathBuf,
        /// Programmes read by the host, only for a Blu-ray folder.
        disc: Option<Disc>,
    },
    /// Finite DVD navigation/transport command, with an acknowledgement identity.
    Control { id: u64, command: Command },
    /// Output consumed the exact decoder epoch and its DSP tail.
    Drained { epoch: u64 },
    /// Language and volume shown on the picture; neither changes decoding.
    Present { presentation: Presentation },
    /// Retire this decoder process.
    Close,
}
/// Bounded decoder observations and actual PCM; never a permission to access another source.
#[derive(Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "snake_case", deny_unknown_fields)]
pub enum Output {
    /// Decoder/window ready, before any Play request.
    Ready { state: Snapshot },
    /// Latest actual transport/menu observation.
    State { state: Snapshot },
    /// Timed decoded native-precision samples, normalized exactly to float64.
    Frames {
        generation: u64,
        format: Format,
        frames: Vec<[f64; 8]>,
    },
    /// All frames of this decoder epoch have been published.
    End { generation: u64, epoch: u64 },
    /// Exact control acknowledgement.
    Reply { id: u64, error: Option<String> },
    /// Listener input from the video window; only Phémios can act on it.
    Request { request: Request },
    /// Sanitized decoder failure.
    Failure { message: String },
    /// User/source-requested closure, distinct from a broken process.
    Closed,
}
/// Emit exact little-endian PCM64; finite control observations retain bounded JSON lines.
/// A NUL tag cannot be mistaken for a JSON message. Header and bus sizes are fixed.
pub fn write_output(writer: &mut impl Write, value: &Output) -> Result<(), String> {
    let Output::Frames {
        generation,
        format,
        frames,
    } = value
    else {
        return write(writer, value);
    };
    format.validate()?;
    if frames.is_empty()
        || frames.len() > 512
        || frames.iter().any(|f| f.iter().any(|v| !v.is_finite()))
    {
        return Err("Bloc PCM DVD invalide.".into());
    }
    let mut bytes = Vec::with_capacity(31 + frames.len() * 64);
    bytes.push(0);
    bytes.extend(generation.to_le_bytes());
    bytes.extend(format.sample_rate.to_le_bytes());
    bytes.extend(format.channel_mask.to_le_bytes());
    bytes.extend(format.decoded_bits.to_le_bytes());
    bytes.extend(format.epoch.to_le_bytes());
    bytes.extend((frames.len() as u16).to_le_bytes());
    for frame in frames {
        for sample in frame {
            bytes.extend(sample.to_le_bytes());
        }
    }
    writer
        .write_all(&bytes)
        .and_then(|_| writer.flush())
        .map_err(|_| "Canal DVD interrompu.".into())
}
/// Validate the binary header before allocating at most 512 complete eight-slot frames.
pub fn read_output(reader: &mut impl BufRead) -> Result<Option<Output>, String> {
    let Some(tag) = reader
        .fill_buf()
        .map_err(|_| "Canal DVD interrompu.")?
        .first()
        .copied()
    else {
        return Ok(None);
    };
    if tag != 0 {
        return read(reader);
    }
    reader.consume(1);
    fn bytes<const N: usize>(reader: &mut impl Read) -> Result<[u8; N], String> {
        let mut bytes = [0; N];
        reader
            .read_exact(&mut bytes)
            .map_err(|_| "PCM DVD tronqué.")?;
        Ok(bytes)
    }
    let generation = u64::from_le_bytes(bytes(reader)?);
    let format = Format {
        sample_rate: u32::from_le_bytes(bytes(reader)?),
        channel_mask: u32::from_le_bytes(bytes(reader)?),
        decoded_bits: u32::from_le_bytes(bytes(reader)?),
        epoch: u64::from_le_bytes(bytes(reader)?),
    };
    format.validate()?;
    let count = usize::from(u16::from_le_bytes(bytes(reader)?));
    if count == 0 || count > 512 {
        return Err("Bloc PCM DVD trop volumineux.".into());
    }
    let mut frames = vec![[0.; 8]; count];
    for frame in &mut frames {
        for sample in frame {
            *sample = f64::from_le_bytes(bytes(reader)?);
        }
    }
    Ok(Some(Output::Frames {
        generation,
        format,
        frames,
    }))
}
/// Read at most one bounded message. Oversize/truncated/invalid input never starts a decoder.
pub fn read<T: serde::de::DeserializeOwned>(
    reader: &mut impl BufRead,
) -> Result<Option<T>, String> {
    let mut bytes = Vec::new();
    loop {
        let next = reader.fill_buf().map_err(|_| "Canal DVD interrompu.")?;
        if next.is_empty() {
            return if bytes.is_empty() {
                Ok(None)
            } else {
                Err("Message DVD tronqué.".into())
            };
        }
        let size = next
            .iter()
            .position(|b| *b == b'\n')
            .map_or(next.len(), |n| n + 1);
        if bytes.len() + size > LIMIT {
            return Err("Message DVD trop volumineux.".into());
        }
        let end = next[size - 1] == b'\n';
        bytes.extend_from_slice(&next[..size]);
        reader.consume(size);
        if end {
            return serde_json::from_slice(&bytes)
                .map(Some)
                .map_err(|_| "Message DVD invalide.".into());
        }
    }
}
/// Publish one bounded JSON line; output is never mixed with logs or arbitrary text.
pub fn write(writer: &mut impl Write, value: &impl Serialize) -> Result<(), String> {
    let mut bytes = serde_json::to_vec(value).map_err(|_| "Message DVD invalide.")?;
    if bytes.len() + 1 > LIMIT {
        return Err("Message DVD trop volumineux.".into());
    }
    bytes.push(b'\n');
    writer
        .write_all(&bytes)
        .and_then(|_| writer.flush())
        .map_err(|_| "Canal DVD interrompu.".into())
}
#[cfg(test)]
#[path = "wire_tests.rs"]
mod tests;

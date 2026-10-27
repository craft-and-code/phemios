//! Exact read-only CUE/APE PCM from the shared native decoder; no subprocesses.
use super::decoded::{self, FAILED, INVALID};
use aede_audio::native::ApePcm16Decoder;
use std::fs::File;

fn reader(file: &File) -> Result<ApePcm16Decoder, String> {
    let decoder = ApePcm16Decoder::open(file.try_clone().map_err(|_| INVALID)?)
        .map_err(|error| format!("Image APE invalide ou non prise en charge : {error}"))?;
    let info = decoder.info();
    if info.sample_rate != 44100 || info.channels != 2 || info.bits != Some(16) {
        return Err(INVALID.into());
    }
    decoded::sectors(info.frames.ok_or(INVALID)?)?;
    Ok(decoder)
}
pub(super) fn frames(file: &File) -> Result<u64, String> {
    let mut input = file.try_clone().map_err(|_| INVALID)?;
    let length = input.metadata().map_err(|_| INVALID)?.len();
    // Retain the fixed-header CD gate, then admit the complete shared profile
    // (including its seek table) before publishing an image selection.
    let inspected = super::ape_header::frames(&mut input, length)?;
    let frames = reader(file)?.info().frames.ok_or(INVALID)?;
    if inspected.is_some_and(|count| count != frames) {
        return Err(INVALID.into());
    }
    Ok(frames)
}
pub(super) struct Ape {
    decoder: ApePcm16Decoder,
    frames: u64,
    position: u64,
    pending: Vec<u8>,
    offset: usize,
    failed: bool,
}
impl Ape {
    pub fn open(file: &File) -> Result<Self, String> {
        let decoder = reader(file)?;
        let frames = decoder.info().frames.ok_or(INVALID)?;
        Ok(Self {
            decoder,
            frames,
            position: 0,
            pending: Vec::new(),
            offset: 0,
            failed: false,
        })
    }
    pub fn read(&mut self, frame: u64, count: usize) -> Result<Vec<u8>, String> {
        if self.failed {
            return Err(FAILED.into());
        }
        let result = self.read_inner(frame, count);
        if result.is_err() {
            self.failed = true;
            self.pending.clear();
        }
        result
    }
    fn read_inner(&mut self, frame: u64, count: usize) -> Result<Vec<u8>, String> {
        if count > 27 * 588
            || frame
                .checked_add(count as u64)
                .is_none_or(|end| end > self.frames)
        {
            return Err(FAILED.into());
        }
        if frame != self.position {
            self.decoder.seek(frame).map_err(|_| FAILED)?;
            self.pending.clear();
            self.offset = 0;
            self.position = frame;
        }
        let mut bytes = Vec::with_capacity(count * 4);
        while bytes.len() < count * 4 {
            if self.offset == self.pending.len() {
                self.pending = self
                    .decoder
                    .next_chunk()
                    .map_err(|_| FAILED)?
                    .ok_or(FAILED)?;
                self.offset = 0;
            }
            let take = (self.pending.len() - self.offset).min(count * 4 - bytes.len());
            bytes.extend_from_slice(&self.pending[self.offset..self.offset + take]);
            self.offset += take;
            self.position += (take / 4) as u64;
        }
        Ok(bytes)
    }
}
#[cfg(test)]
#[path = "ape_tests.rs"]
mod tests;

//! Preserve one shared converter across compatible non-overlapping visits.
use super::{Mixer, Voice};
use crate::playback::processing::{Part, Processing};
fn feed(voice: &mut Voice, processing: &mut Processing) -> Result<Vec<Part>, String> {
    if voice.format.is_none()
        || voice.failure.is_some()
        || voice.frames.len() >= 16384
        || voice.sealed
    {
        return Ok(Vec::new());
    }
    let mut parts = Vec::new();
    if !voice.started_processing {
        let (tone, gain) = voice.controls()?;
        parts.extend(processing.begin_output_filtered(
            voice.token,
            voice.format.as_ref().ok_or("Format PCM absent.")?.rate,
            tone,
            gain,
            voice.policy == super::super::Policy::Dsp && voice.settings.requires_post(),
            voice.album_filter()?,
        )?);
        voice.started_processing = true;
    }
    if !voice.raw.is_empty() {
        let raw = voice.take_raw()?;
        parts.extend(processing.push(&raw)?);
    }
    if voice.source_ended && voice.raw.is_empty() {
        parts.extend(processing.end()?);
        voice.sealed = true;
    }
    Ok(parts)
}
impl Mixer<'_> {
    fn distribute(&mut self, parts: Vec<Part>) -> Result<(), String> {
        for part in parts {
            if self.current.token == part.token {
                self.current.accept(part)?;
            } else if let Some(voice) = self.next.as_mut().filter(|v| v.token == part.token) {
                voice.accept(part)?;
            } else if let Some(voice) = self.retired.as_mut().filter(|v| v.token == part.token) {
                voice.accept(part)?;
            } else {
                return Err("Une source PCM traitée a été retirée.".into());
            }
        }
        Ok(())
    }
    pub(super) fn process_sources(&mut self) -> Result<(), String> {
        if self.current.independent {
            self.current.process_own()?;
        } else {
            let parts = feed(&mut self.current, &mut self.processing)?;
            self.distribute(parts)?;
        }
        if let Some(next) = &mut self.next
            && next.independent
            && !self.current.changes_speakers(next)
        {
            next.process_own()?;
        }
        if self.current.independent || self.current.sealed {
            let ready = self.next.as_ref().is_some_and(|v| {
                !v.independent
                    && v.failure.is_none()
                    && v.format.is_some()
                    && !self.current.changes_speakers(v)
            });
            if ready {
                let next = self.next.as_mut().ok_or("Source suivante absente.")?;
                // Incoming samples can influence the preceding FIR tail before
                // their own output starts. Reserve that occurrence before feeding it.
                if !next.reserved {
                    if !crate::playback::removal::reserve_mix(
                        self.state,
                        self.current.index,
                        next.index,
                    )? {
                        return Ok(());
                    }
                    self.current.reserved = true;
                    next.reserved = true;
                }
                let parts = feed(next, &mut self.processing)?;
                self.distribute(parts)?;
                if self.next.as_ref().is_some_and(|voice| voice.sealed) && !self.current.ended {
                    // Two sub-filter-length visits can exhaust our bounded
                    // lookahead before either produces its final frame. Flush
                    // this pair rather than waiting for an unopenable third visit.
                    let parts = self.processing.finish()?;
                    self.distribute(parts)?;
                }
            } else if !self.current.independent && self.current.sealed {
                let finish = match &self.next {
                    Some(v) => {
                        v.independent || v.failure.is_some() || self.current.changes_speakers(v)
                    }
                    None => self.successor()?.is_none(),
                };
                if finish {
                    let parts = self.processing.finish()?;
                    self.distribute(parts)?;
                }
            }
        }
        Ok(())
    }
}

use serde::{Deserialize, Serialize};
/// Actual native decoder format in ascending WAVE speaker order, never an inferred stereo mix.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", deny_unknown_fields)]
pub struct Format {
    /// Decoded source clock; the reader must never replace it with a fixed 48 kHz clock.
    pub sample_rate: u32,
    /// Known source speakers, including a distinct LFE channel.
    pub channel_mask: u32,
    /// Decoder representation before the lossless float64 handoff; zero means unspecified.
    pub decoded_bits: u32,
    /// Changes on format setup or decoder flush, including a same-format seek.
    pub epoch: u64,
}
impl Format {
    /// Count source speakers; unused transport slots are always zero.
    pub fn channels(self) -> usize {
        self.channel_mask.count_ones() as usize
    }
    /// Admit only conventional bounded PCM formats. Unknown speakers are never guessed.
    pub fn validate(self) -> Result<(), String> {
        if !(8000..=384000).contains(&self.sample_rate)
            || self.channel_mask == 0
            || self.channel_mask & !0x73f != 0
            || self.channels() > 8
            || ![0, 8, 16, 20, 24, 32, 64].contains(&self.decoded_bits)
            || self.epoch == 0
        {
            return Err("Format PCM DVD inconnu ou invalide.".into());
        }
        Ok(())
    }
    pub(crate) fn vlc(
        rate: u32,
        mask: u32,
        bits: u32,
        epoch: u64,
    ) -> Result<(Self, [usize; 8]), String> {
        // VLC's order is FL FR SL SR BL BR BC FC LFE; the common DSP uses WAVE mask order.
        let roles = [
            (0x2, 0x1),
            (0x4, 0x2),
            (0x100, 0x200),
            (0x200, 0x400),
            (0x20, 0x10),
            (0x40, 0x20),
            (0x10, 0x100),
            (0x1, 0x4),
            (0x1000, 0x8),
        ];
        if mask & !0x1377 != 0 {
            return Err("Disposition DVD inconnue.".into());
        }
        let speakers = roles
            .iter()
            .filter(|(v, _)| mask & v != 0)
            .map(|(_, w)| *w)
            .collect::<Vec<u32>>();
        let channel_mask = speakers.iter().fold(0, |a, b| a | b);
        let mut order = [0; 8];
        let mut sorted = speakers.clone();
        sorted.sort_unstable();
        for (i, role) in sorted.iter().enumerate().take(8) {
            order[i] = speakers
                .iter()
                .position(|v| v == role)
                .ok_or("Canal DVD absent.")?;
        }
        let format = Self {
            sample_rate: rate,
            channel_mask,
            decoded_bits: bits,
            epoch,
        };
        format.validate()?;
        Ok((format, order))
    }
}

//! Actual native speaker destination; stereo adaptation requires source opt-in.
use aede_audio::{
    dsp::{ChannelLayout, PcmFormat},
    playback::SpeakerMapper,
};
pub(super) fn output(
    input: PcmFormat,
    channels: usize,
    allow_stereo: bool,
) -> Result<ChannelLayout, String> {
    if !(1..=8).contains(&channels) || (channels == 1 && input.channels() > 1) {
        return Err("Disposition de la sortie audio incompatible avec la source.".into());
    }
    let candidate = if input.channels() <= 2 {
        Some(ChannelLayout::STEREO)
    } else if channels == usize::from(input.channels()) {
        Some(input.layout())
    } else if channels == 8 {
        Some(ChannelLayout::Mask(0x63f))
    } else {
        None
    };
    if let Some(layout) =
        candidate.filter(|layout| SpeakerMapper::new(input.layout(), *layout).is_ok())
    {
        return Ok(layout);
    }
    if allow_stereo && input.channels() > 2 {
        SpeakerMapper::new(input.layout(), ChannelLayout::STEREO)?;
        return Ok(ChannelLayout::STEREO);
    }
    Err("La sortie ne conserve pas tous les canaux du disque.".into())
}
#[cfg(test)]
#[path = "media_layout_tests.rs"]
mod tests;

//! Admit the device layout before any source frame enters the shared converter.
use super::*;
impl Mixer<'_> {
    pub(super) fn admit_speakers(&mut self) -> Result<(), String> {
        if self.speakers_admitted || self.sent != 0 || self.current.started_processing {
            return Ok(());
        }
        let Some(format) = &self.current.format else {
            return Ok(());
        };
        if format.channels <= 2 {
            self.output
                .admit_presentation_precision(format.layout, format.source_bits())?;
            self.speakers_admitted = true;
            return Ok(());
        }
        let (device, settings, volume) = {
            (
                self.device.clone(),
                self.current.settings.clone(),
                f64::from_bits(self.signals.volume.load(Ordering::Relaxed)),
            )
        };
        self.signals.paused.store(true, Ordering::Release);
        let output = Output::open_speakers(
            &device,
            self.signals.clone(),
            Some(format.rate),
            settings.render,
            format.channels as u16,
            self.current.policy == super::super::Policy::Dsp,
            0,
            false,
        )?;
        let layout = if output.channels > 2 {
            if output.channels == format.channels {
                format.layout
            } else {
                aede_audio::dsp::ChannelLayout::Mask(0x63f)
            }
        } else {
            aede_audio::dsp::ChannelLayout::STEREO
        };
        self.current.output_rate = output.rate;
        self.current.output_layout = layout;
        self.processing = super::super::processing::Processing::with_quality(
            output.rate,
            settings.render.quality,
        );
        self.post = if self.current.policy == super::super::Policy::Dsp {
            super::super::post_processing::Post::for_live_profile(
                output.rate,
                output.channels.max(2),
                &settings,
                volume,
            )
            .map(Some)?
        } else {
            None
        };
        self.signals
            .processed
            .store(self.post.is_some(), Ordering::Release);
        output.admit_presentation_precision(layout, format.source_bits())?;
        self.output = output;
        self.speakers_admitted = true;
        Ok(())
    }
}

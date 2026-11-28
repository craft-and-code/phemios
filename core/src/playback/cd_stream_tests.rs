use super::*;
#[test]
fn actual_cue_pcm_keeps_every_cd_word_and_uses_the_shared_dsp_gain() {
    let directory = std::env::temp_dir().join(format!(
        "phemios-cd-dsp-{}-{:?}",
        std::process::id(),
        std::thread::current().id()
    ));
    std::fs::create_dir(&directory).unwrap();
    let pcm = (0..588 * 24)
        .flat_map(|i| [(i % 1000) as i16 - 500, 400 - (i % 700) as i16])
        .flat_map(i16::to_le_bytes)
        .collect::<Vec<_>>();
    std::fs::write(directory.join("audio.bin"), pcm).unwrap();
    std::fs::write(
        directory.join("audio.cue"),
        "FILE \"audio.bin\" BINARY\n TRACK 01 AUDIO\n INDEX 01 00:00:00\n",
    )
    .unwrap();
    let mut library = phemios_cd::Library::default();
    let id = library.open_image(&directory.join("audio.cue")).unwrap();
    let disc = library
        .snapshot()
        .iter()
        .find(|d| d.id == id)
        .unwrap()
        .disc
        .clone()
        .unwrap();
    disc.with_stream(
        1,
        || true,
        |reader| {
            let chunk = reader.next_chunk()?.ok_or("Fixture PCM absent")?;
            let frames = chunk
                .frames()
                .map(|f| [f[0], f[1], 0., 0., 0., 0., 0., 0.])
                .collect::<Vec<_>>();
            let mut plain = processor(
                profile(super::super::Policy::WithoutEffects, &Default::default())?,
                1.,
            )?;
            let mut output = Vec::new();
            for part in frames.chunks(8192) {
                output.extend(plain.push(part, 1.)?);
            }
            output.extend(plain.finish(1.)?);
            assert_eq!(output, frames);
            let settings = aede_audio::playback::PlaybackProfile {
                preamp: -6.,
                ..Default::default()
            };
            let mut processed = processor(profile(super::super::Policy::Dsp, &settings)?, 1.)?;
            let changed = processed.push(&frames[..512], 1.)?;
            assert_ne!(changed, frames[..changed.len()]);
            assert_eq!(processed.diagnostics().source_gain_db, Some(-6.));
            Ok(())
        },
    )
    .unwrap();
    drop(disc);
    drop(library);
    std::fs::remove_dir_all(directory).unwrap();
}
#[test]
fn cd_clock_is_exact_and_unknown_loudness_cannot_change_its_source_gain() {
    let settings = aede_audio::playback::PlaybackProfile {
        normalize: aede_audio::playback::Normalization::Album,
        ..Default::default()
    };
    assert_eq!(
        profile(super::super::Policy::Dsp, &settings)
            .unwrap()
            .normalize,
        aede_audio::playback::Normalization::Off
    );
    let mut changed = settings;
    changed.render.output_rate = Some(96000);
    assert!(profile(super::super::Policy::Dsp, &changed).is_err());
}

use super::*;
use crate::Library;
use std::{
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};
static NEXT: AtomicU64 = AtomicU64::new(0);
struct Fixture(PathBuf);
impl Fixture {
    fn new(extension: &str) -> Self {
        let dir = std::env::temp_dir().join(format!(
            "phemios-image-format-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::SeqCst)
        ));
        std::fs::create_dir(&dir).unwrap();
        std::fs::copy(
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join(format!("tests/fixtures/ramp.{extension}")),
            dir.join(format!("disc.{extension}")),
        )
        .unwrap();
        std::fs::write(dir.join("disc.cue"), format!("FILE disc.{extension} WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:00\nTRACK 02 AUDIO\nINDEX 01 00:01:00")).unwrap();
        Self(dir)
    }
    fn disc(&self) -> Disc {
        Image::open(&self.0.join("disc.cue"), "0000000000000001".into()).unwrap()
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn exact_source(extension: &str) {
    let fixture = Fixture::new(extension);
    let disc = fixture.disc();
    assert_eq!(
        disc.tracks
            .iter()
            .map(Track::duration_ms)
            .collect::<Vec<_>>(),
        [1000, 2000]
    );
    disc.with_stream(
        2,
        || true,
        |reader| {
            for seek in [589, 70000, 0, 88200] {
                reader.seek(seek)?;
                let mut position = 75 * 588 + seek;
                let mut frames = 0;
                while let Some(chunk) = reader.next_chunk()? {
                    assert!(chunk.frames().len() <= 27 * 588);
                    for frame in chunk.frames() {
                        let expected = (position % 30001) as i16 - 15000;
                        assert_eq!(
                            frame,
                            [f64::from(expected) / 32768., -f64::from(expected) / 32768.],
                            "{extension} frame {position}"
                        );
                        position += 1;
                        frames += 1;
                    }
                }
                assert_eq!(frames, 150 * 588 - seek);
            }
            Ok(())
        },
    )
    .unwrap();
}
#[test]
fn real_flac_and_wave_images_preserve_every_sample_across_track_bounds_and_seeks() {
    for extension in ["flac", "wav"] {
        exact_source(extension);
    }
}
#[test]
fn compressed_images_are_revalidated_and_invalid_replacements_preserve_the_selection() {
    for extension in ["flac", "ape"] {
        let fixture = Fixture::new(extension);
        let mut library = Library::default();
        library.open_image(&fixture.0.join("disc.cue")).unwrap();
        let disc = fixture.disc();
        std::fs::write(fixture.0.join(format!("disc.{extension}")), [0; 64]).unwrap();
        assert!(
            disc.with_stream(1, || true, |r| r.next_chunk().map(|_| ()))
                .is_err()
        );
        assert!(library.open_image(&fixture.0.join("disc.cue")).is_err());
        assert_eq!(library.snapshot().len(), 1);
    }
}
#[test]
fn non_cd_quality_wave_is_refused_without_resampling_or_truncating() {
    for (offset, bytes) in [
        (24, 48000u32.to_le_bytes().to_vec()),
        (22, 1u16.to_le_bytes().to_vec()),
        (34, 24u16.to_le_bytes().to_vec()),
    ] {
        let fixture = Fixture::new("wav");
        let path = fixture.0.join("disc.wav");
        let mut file = std::fs::read(&path).unwrap();
        file[offset..offset + bytes.len()].copy_from_slice(&bytes);
        std::fs::write(path, file).unwrap();
        assert!(Image::open(&fixture.0.join("disc.cue"), "x".into()).is_err());
    }
}
#[test]
fn ape_images_preserve_every_sample_without_optional_external_tools() {
    exact_source("ape");
}

#[test]
fn mixed_wave_and_flac_files_retain_independent_origins_and_image_refresh_identity() {
    let fixture = Fixture::new("flac");
    std::fs::copy(
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ramp.wav"),
        fixture.0.join("second.wav"),
    )
    .unwrap();
    std::fs::write(fixture.0.join("disc.cue"), "FILE disc.flac WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:00\nFILE second.wav WAVE\nTRACK 02 AUDIO\nINDEX 01 00:00:00").unwrap();
    let mut library = Library::default();
    let id = library.open_image(&fixture.0.join("disc.cue")).unwrap();
    let token = library.snapshot()[0].disc.as_ref().unwrap().token.clone();
    library.refresh_image(&id).unwrap();
    let disc = library.disc(&token).unwrap();
    for track in [1, 2] {
        disc.with_stream(
            track,
            || true,
            |r| {
                let first = r.next_chunk()?.unwrap().frames().next().unwrap();
                assert_eq!(first, [-15000. / 32768., 15000. / 32768.]);
                Ok(())
            },
        )
        .unwrap();
    }
}
#[test]
fn mismatched_cue_storage_and_corrupt_container_headers_are_refused() {
    let fixture = Fixture::new("flac");
    for text in [
        "FILE disc.flac BINARY",
        "FILE disc.flac APE",
        "FILE disc.flac MOTOROLA",
    ] {
        let cue = format!("{text}\nTRACK 01 AUDIO\nINDEX 01 00:00:00");
        std::fs::write(fixture.0.join("disc.cue"), cue).unwrap();
        assert!(Image::open(&fixture.0.join("disc.cue"), "x".into()).is_err());
    }
    std::fs::write(fixture.0.join("disc.flac"), [0; 100]).unwrap();
    std::fs::write(
        fixture.0.join("disc.cue"),
        "FILE disc.flac WAVE\nTRACK 01 AUDIO\nINDEX 01 00:00:00",
    )
    .unwrap();
    assert!(Image::open(&fixture.0.join("disc.cue"), "x".into()).is_err());
}

#[test]
fn mixed_ape_and_flac_files_keep_independent_decoder_origins() {
    let fixture = Fixture::new("ape");
    std::fs::copy(
        PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/ramp.flac"),
        fixture.0.join("second.flac"),
    )
    .unwrap();
    std::fs::write(fixture.0.join("disc.cue"),"FILE disc.ape APE\nTRACK 01 AUDIO\nINDEX 01 00:00:00\nFILE second.flac FLAC\nTRACK 02 AUDIO\nINDEX 01 00:00:00").unwrap();
    let disc = fixture.disc();
    for track in [1, 2, 1] {
        disc.with_stream(
            track,
            || true,
            |reader| {
                reader.seek(73729)?;
                let first = reader.next_chunk()?.unwrap().frames().next().unwrap();
                let sample = (73729 % 30001) as i16 - 15000;
                assert_eq!(
                    first,
                    [f64::from(sample) / 32768., -f64::from(sample) / 32768.]
                );
                Ok(())
            },
        )
        .unwrap();
    }
}

#[test]
fn cd_wave_images_require_the_front_stereo_pair_instead_of_relabelling_speakers() {
    for mask in [0x3_u32, 0xc, 0x30, 0x600] {
        let fixture = Fixture::new("wav");
        let path = fixture.0.join("disc.wav");
        let original = std::fs::read(&path).unwrap();
        assert_eq!(&original[12..16], b"fmt ");
        assert_eq!(u32::from_le_bytes(original[16..20].try_into().unwrap()), 16);
        let mut extended = original[..12].to_vec();
        extended.extend_from_slice(b"fmt ");
        extended.extend_from_slice(&40_u32.to_le_bytes());
        extended.extend_from_slice(&0xfffe_u16.to_le_bytes());
        extended.extend_from_slice(&original[22..36]);
        extended.extend_from_slice(&22_u16.to_le_bytes());
        extended.extend_from_slice(&16_u16.to_le_bytes());
        extended.extend_from_slice(&mask.to_le_bytes());
        extended.extend_from_slice(&[
            1, 0, 0, 0, 0, 0, 0x10, 0, 0x80, 0, 0, 0xaa, 0, 0x38, 0x9b, 0x71,
        ]);
        extended.extend_from_slice(&original[36..]);
        let size = (extended.len() - 8) as u32;
        extended[4..8].copy_from_slice(&size.to_le_bytes());
        std::fs::write(&path, extended).unwrap();
        let opened = Image::open(&fixture.0.join("disc.cue"), "stereo-image".into());
        assert_eq!(
            opened.is_ok(),
            mask == 0x3,
            "unexpected admission for WAVE speaker mask {mask:#x}"
        );
        if let Ok(disc) = opened {
            disc.with_stream(
                1,
                || true,
                |reader| {
                    let first = reader.next_chunk()?.unwrap().frames().next().unwrap();
                    assert_eq!(first, [-15000. / 32768., 15000. / 32768.]);
                    Ok(())
                },
            )
            .unwrap();
        }
    }
}

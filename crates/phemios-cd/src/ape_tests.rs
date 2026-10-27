use super::*;
use std::{
    fs,
    path::PathBuf,
    sync::atomic::{AtomicU64, Ordering},
};
static NEXT: AtomicU64 = AtomicU64::new(0);
const SOURCE: &[u8] = include_bytes!("../tests/fixtures/ramp.ape");
struct Fixture(PathBuf);
impl Fixture {
    fn new(bytes: &[u8]) -> Self {
        let path = std::env::temp_dir().join(format!(
            "phemios-native-ape-{}-{}",
            std::process::id(),
            NEXT.fetch_add(1, Ordering::Relaxed)
        ));
        fs::write(&path, bytes).unwrap();
        Self(path)
    }
    fn file(&self) -> File {
        File::open(&self.0).unwrap()
    }
}
impl Drop for Fixture {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.0);
    }
}
#[test]
fn native_admission_requires_cd_precision_rate_channels_and_integral_sectors() {
    assert_eq!(frames(&Fixture::new(SOURCE).file()).unwrap(), 132300);
    for (offset, value, size) in [(68, 24u32, 2), (70, 1, 2), (72, 48000, 4), (60, 58573, 4)] {
        let mut bytes = SOURCE.to_vec();
        bytes[offset..offset + size].copy_from_slice(&value.to_le_bytes()[..size]);
        assert!(
            frames(&Fixture::new(&bytes).file()).is_err(),
            "offset {offset}"
        );
    }
}
#[test]
fn native_admission_refuses_unsupported_versions_bad_seek_tables_and_truncation() {
    let mut old = SOURCE.to_vec();
    old[4..6].copy_from_slice(&3790u16.to_le_bytes());
    assert!(
        frames(&Fixture::new(&old).file())
            .unwrap_err()
            .contains("unsupported APE version")
    );
    let mut bad = SOURCE.to_vec();
    bad[76..80].copy_from_slice(&u32::MAX.to_le_bytes());
    assert!(frames(&Fixture::new(&bad).file()).is_err());
    assert!(frames(&Fixture::new(&SOURCE[..SOURCE.len() - 1]).file()).is_err());
}
#[test]
fn native_reader_returns_exact_bounded_bytes_across_ape_frame_seeks() {
    let fixture = Fixture::new(SOURCE);
    let file = fixture.file();
    let mut ape = Ape::open(&file).unwrap();
    for (start, count) in [
        (0, 588),
        (73727, 3),
        (73728, 588),
        (132299, 1),
        (132300, 0),
        (588, 27 * 588),
    ] {
        let bytes = ape.read(start, count).unwrap();
        assert_eq!(bytes.len(), count * 4);
        for (index, frame) in bytes.as_chunks::<4>().0.iter().enumerate() {
            let left = ((start + index as u64) % 30001) as i16 - 15000;
            assert_eq!(
                *frame,
                [left.to_le_bytes(), (-left).to_le_bytes()]
                    .concat()
                    .as_slice()
            );
        }
    }
    assert!(ape.read(0, 27 * 588 + 1).is_err());
    assert!(ape.read(0, 1).is_err());
    assert_eq!(fs::read(&fixture.0).unwrap(), SOURCE);
}
#[test]
fn prefixed_modern_images_use_native_admission_and_exact_seeking() {
    let fixture = Fixture::new(&[b"ID3\x04\0\0\0\0\0\0".as_slice(), SOURCE].concat());
    let file = fixture.file();
    assert_eq!(frames(&file).unwrap(), 132300);
    let mut ape = Ape::open(&file).unwrap();
    assert_eq!(
        ape.read(30000, 1).unwrap(),
        [15000i16.to_le_bytes(), (-15000i16).to_le_bytes()].concat()
    );
}
#[test]
fn corrupted_frames_retire_the_visit_without_partial_pcm() {
    let mut bytes = SOURCE.to_vec();
    bytes[300] ^= 0x7f;
    let fixture = Fixture::new(&bytes);
    let mut ape = Ape::open(&fixture.file()).unwrap();
    assert!(ape.read(0, 588).is_err());
    assert!(ape.read(73728, 588).is_err());
}

#[test]
fn distributed_notices_match_the_linked_shared_decoders() {
    assert_eq!(
        include_str!("../THIRD_PARTY_NOTICES.txt"),
        aede_audio::native::THIRD_PARTY_NOTICES
    );
}

#[test]
fn historical_cd_images_preserve_exact_frames_seeks_and_refuse_non_cd_properties() {
    let original = include_bytes!("../tests/fixtures/silence-3970.ape");
    let fixture = Fixture::new(original);
    assert_eq!(frames(&fixture.file()).unwrap(), 882000);
    let mut ape = Ape::open(&fixture.file()).unwrap();
    for start in [0, 294911, 294912, 294913, 589824, 881999, 882000, 588] {
        let count = (882000 - start).min(588) as usize;
        assert_eq!(ape.read(start, count).unwrap(), vec![0; count * 4]);
    }
    for (at, value, width) in [(10, 1u32, 2), (12, 48000, 4), (8, 42, 2), (28, 292177, 4)] {
        let mut b = original.to_vec();
        b[at..at + width].copy_from_slice(&value.to_le_bytes()[..width]);
        assert!(frames(&Fixture::new(&b).file()).is_err());
    }
    let mut b = original.to_vec();
    b[44] ^= 1;
    let fixture = Fixture::new(&b);
    let mut ape = Ape::open(&fixture.file()).unwrap();
    assert!(ape.read(0, 588).is_err());
    assert!(ape.read(294912, 588).is_err());
}

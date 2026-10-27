use super::*;
use std::io::Cursor;
const SOURCE: &[u8] = include_bytes!("../tests/fixtures/ramp.ape");
fn inspect(bytes: &[u8]) -> Result<Option<u64>, String> {
    frames(&mut Cursor::new(bytes), bytes.len() as u64)
}

#[test]
fn real_ape_descriptor_yields_exact_cd_frames_without_an_executable() {
    assert_eq!(inspect(SOURCE).unwrap(), Some(132300));
}

#[test]
fn unsupported_layouts_and_inconsistent_durations_are_refused() {
    for (offset, value) in [
        (68, 24), // Precision.
        (70, 1),  // Channels.
        (72, 48000),
        (56, 0),        // Blocks per frame.
        (60, 0),        // Final frame.
        (60, 73729),    // Final exceeds ordinary frame.
        (64, 0),        // No frames.
        (64, 3),        // Incomplete seek table.
        (60, 58573),    // Not an integral CD sector.
        (56, u32::MAX), // CD duration limit.
    ] {
        let mut bytes = SOURCE.to_vec();
        // Precision and channel fields are u16, the other fields are u32.
        let value: u32 = value;
        let size = if offset == 68 || offset == 70 { 2 } else { 4 };
        bytes[offset..offset + size].copy_from_slice(&value.to_le_bytes()[..size]);
        assert!(inspect(&bytes).is_err(), "offset {offset}, value {value}");
    }
}

#[test]
fn bad_extents_and_truncated_headers_never_fall_back() {
    for length in [0, 7, 8, 51, 52, 75, SOURCE.len() - 1] {
        assert!(inspect(&SOURCE[..length]).is_err(), "length {length}");
    }
    for (offset, value) in [
        (8, 51),
        (8, u32::MAX),
        (12, 23),
        (12, u32::MAX),
        (16, 7),
        (24, 0),
        (28, u32::MAX),
        (32, u32::MAX),
    ] {
        let mut bytes = SOURCE.to_vec();
        let value: u32 = value;
        bytes[offset..offset + 4].copy_from_slice(&value.to_le_bytes());
        assert!(inspect(&bytes).is_err(), "offset {offset}, value {value}");
    }
}

#[test]
fn extended_descriptor_and_header_sizes_are_respected() {
    let mut bytes = SOURCE.to_vec();
    bytes.splice(52..52, [0; 8]);
    bytes[8..12].copy_from_slice(&60u32.to_le_bytes());
    bytes.splice(84..84, [0; 4]);
    bytes[12..16].copy_from_slice(&28u32.to_le_bytes());
    assert_eq!(inspect(&bytes).unwrap(), Some(132300));
}

#[test]
fn old_and_prefixed_files_remain_distinct_from_corrupt_modern_headers() {
    let mut old = SOURCE.to_vec();
    old[4..6].copy_from_slice(&3970u16.to_le_bytes());
    assert_eq!(inspect(&old).unwrap(), None);
    let mut prefixed = b"ID3\x04\0\0\0\0\0\0".to_vec();
    prefixed.extend_from_slice(SOURCE);
    assert_eq!(inspect(&prefixed).unwrap(), None);
}

#[test]
fn inspection_reads_only_fixed_headers_even_with_large_extensions() {
    struct Bounded {
        inner: Cursor<Vec<u8>>,
        read: usize,
    }
    impl Read for Bounded {
        fn read(&mut self, target: &mut [u8]) -> std::io::Result<usize> {
            assert!(self.read + target.len() <= 76);
            let n = self.inner.read(target)?;
            self.read += n;
            Ok(n)
        }
    }
    impl Seek for Bounded {
        fn seek(&mut self, position: SeekFrom) -> std::io::Result<u64> {
            self.inner.seek(position)
        }
    }
    let mut bytes = SOURCE.to_vec();
    bytes.splice(52..52, vec![0; 65536]);
    bytes[8..12].copy_from_slice(&65588u32.to_le_bytes());
    let length = bytes.len() as u64;
    let mut input = Bounded {
        inner: Cursor::new(bytes),
        read: 0,
    };
    assert_eq!(frames(&mut input, length).unwrap(), Some(132300));
    assert_eq!(input.read, 76);
}

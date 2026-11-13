use super::*;

#[test]
fn reads_a_title_after_empty_blocks_without_splitting_apostrophes() {
    let metadata = b"StreamTitle='Example - Don't stop';StreamUrl='';";
    let size = metadata.len().div_ceil(16);
    let mut stream = vec![0, 0, 0, 0, 0, size as u8];
    stream.extend(metadata);
    stream.resize(6 + size * 16, 0);
    assert_eq!(
        icy_title(&mut stream.as_slice(), 2).unwrap().as_deref(),
        Some("Example - Don't stop")
    );
}

#[test]
fn refuses_oversized_intervals_and_handles_empty_or_truncated_streams() {
    assert_eq!(icy_title(&mut &[][..], MAX_INTERVAL + 1).unwrap(), None);
    assert_eq!(icy_title(&mut &[0; 12][..], 2).unwrap(), None);
    assert!(icy_title(&mut &[0, 0, 1][..], 2).is_err());
}

#[test]
fn skips_empty_title_fields_before_the_next_track() {
    let mut stream = Vec::new();
    for block in [
        b"StreamTitle=' ';".as_slice(),
        b"StreamTitle='Band - Song';".as_slice(),
    ] {
        let size = block.len().div_ceil(16);
        stream.extend([0, size as u8]);
        stream.extend(block);
        stream.resize(stream.len() + size * 16 - block.len(), 0);
    }
    assert_eq!(
        icy_title(&mut stream.as_slice(), 1).unwrap().as_deref(),
        Some("Band - Song")
    );
}

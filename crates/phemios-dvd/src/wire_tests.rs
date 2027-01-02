use super::*;
#[test]
fn bounded_pipe_refuses_truncation_oversize_and_unrecognized_commands() {
    assert!(
        read::<Input>(&mut std::io::Cursor::new(
            b"{\"type\":\"close\"}".as_slice()
        ))
        .is_err()
    );
    assert!(
        read::<Input>(&mut std::io::Cursor::new(
            b"{\"type\":\"shell\"}\n".as_slice()
        ))
        .is_err()
    );
    assert!(read::<Input>(&mut std::io::Cursor::new(vec![b'x'; LIMIT + 1])).is_err());
    let mut bytes = Vec::new();
    write(&mut bytes, &Input::Close).unwrap();
    assert!(matches!(
        read::<Input>(&mut std::io::Cursor::new(bytes)).unwrap(),
        Some(Input::Close)
    ));
}
#[test]
fn decoder_pipe_retains_native_clock_all_speakers_and_float64_low_bits() {
    let format = crate::Format {
        sample_rate: 96000,
        channel_mask: 0x3f,
        decoded_bits: 32,
        epoch: 2,
    };
    let frame = [0.5 + 2_f64.powi(-40), -0.2, 0.3, 0.4, 0.5, 0.6, 0., 0.];
    let mut bytes = Vec::new();
    write_output(
        &mut bytes,
        &Output::Frames {
            generation: 8,
            format,
            frames: vec![frame; 512],
        },
    )
    .unwrap();
    let Some(Output::Frames {
        generation,
        format: actual,
        frames,
    }) = read_output(&mut std::io::Cursor::new(bytes)).unwrap()
    else {
        panic!("Missing decoder PCM")
    };
    assert_eq!(generation, 8);
    assert_eq!(actual, format);
    assert_eq!(frames, vec![frame; 512]);
}
#[test]
fn normalized_pcm24_words_survive_the_decoder_pipe_exactly() {
    let format = crate::Format {
        sample_rate: 96000,
        channel_mask: 3,
        decoded_bits: 32,
        epoch: 1,
    };
    let frame = [
        0.13129198551177979,
        -0.13129198551177979,
        0.,
        0.,
        0.,
        0.,
        0.,
        0.,
    ];
    let mut bytes = Vec::new();
    write_output(
        &mut bytes,
        &Output::Frames {
            generation: 1,
            format,
            frames: vec![frame],
        },
    )
    .unwrap();
    let Some(Output::Frames { frames, .. }) =
        read_output(&mut std::io::Cursor::new(bytes)).unwrap()
    else {
        panic!("Missing PCM24")
    };
    assert_eq!(frames, [frame]);
}
#[test]
fn binary_pcm_boundaries_survive_short_reads_and_cannot_consume_the_next_control() {
    let format = Format {
        sample_rate: 48000,
        channel_mask: 3,
        decoded_bits: 24,
        epoch: 1,
    };
    let frame = [-0., 0.25 + 2_f64.powi(-45), 0., 0., 0., 0., 0., 0.];
    let mut bytes = Vec::new();
    write_output(
        &mut bytes,
        &Output::Frames {
            generation: 7,
            format,
            frames: vec![frame; 512],
        },
    )
    .unwrap();
    assert_eq!(bytes.len(), 31 + 512 * 64);
    write_output(
        &mut bytes,
        &Output::End {
            generation: 7,
            epoch: 1,
        },
    )
    .unwrap();
    let mut input = std::io::BufReader::with_capacity(1, std::io::Cursor::new(bytes));
    let Some(Output::Frames { frames, .. }) = read_output(&mut input).unwrap() else {
        panic!("Missing PCM");
    };
    assert_eq!(frames.len(), 512);
    for actual in frames {
        for (actual, expected) in actual.iter().zip(frame) {
            assert_eq!(actual.to_bits(), expected.to_bits());
        }
    }
    assert!(matches!(
        read_output(&mut input).unwrap(),
        Some(Output::End {
            generation: 7,
            epoch: 1
        })
    ));
    assert!(read_output(&mut input).unwrap().is_none());
}
#[test]
fn binary_pcm_refuses_an_oversize_count_and_truncated_header_or_samples() {
    let format = Format {
        sample_rate: 96000,
        channel_mask: 3,
        decoded_bits: 24,
        epoch: 1,
    };
    let mut bytes = Vec::new();
    write_output(
        &mut bytes,
        &Output::Frames {
            generation: 1,
            format,
            frames: vec![[0.; 8]],
        },
    )
    .unwrap();
    for length in [1, 8, 30, 31, 40, bytes.len() - 1] {
        assert!(read_output(&mut std::io::Cursor::new(&bytes[..length])).is_err());
    }
    bytes[29..31].copy_from_slice(&513u16.to_le_bytes());
    assert!(read_output(&mut std::io::Cursor::new(bytes)).is_err());
}

#[test]
fn window_requests_and_presentation_cross_the_pipe_without_extra_fields() {
    use crate::controls::{Presentation, Request};
    let mut bytes = Vec::new();
    let request = Request::Seek { position_ms: 42 };
    write_output(
        &mut bytes,
        &Output::Request {
            request: request.clone(),
        },
    )
    .unwrap();
    let Some(Output::Request { request: read }) = read_output(&mut bytes.as_slice()).unwrap()
    else {
        panic!("expected a request");
    };
    assert_eq!(read, request);
    let presentation = Presentation {
        french: true,
        volume: 0.4,
    };
    let mut bytes = Vec::new();
    write(&mut bytes, &Input::Present { presentation }).unwrap();
    let Some(Input::Present { presentation: read }) =
        super::read::<Input>(&mut bytes.as_slice()).unwrap()
    else {
        panic!("expected a presentation");
    };
    assert_eq!(read, presentation);
    let injected = br#"{"type":"request","request":{"kind":"seek","position_ms":1,"path":"/etc"}}
"#;
    assert!(read_output(&mut injected.as_slice()).is_err());
}

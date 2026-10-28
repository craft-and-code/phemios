use super::super::Policy;
use super::*;
fn header() -> Value {
    json!({"type":"format", "track":"track:dsd", "encoding":"dsd16le", "sample_rate":176400, "channels":2, "source_rate":2822400, "source_samples":2822417, "position_samples":16, "position_ms":0, "duration_ms":1000, "epoch":3})
}
#[test]
fn dop_requests_original_bits_without_pcm_rate_gain_or_effects() {
    let request: Value = serde_json::from_str(&start("track:dsd").unwrap()).unwrap();
    assert_eq!(request["dsd_output"], "dop");
    assert_eq!(request["normalize"], "off");
    for key in ["sample_rate", "bass", "treble", "volume", "crossfade"] {
        assert!(request.get(key).is_none(), "{key}");
    }
    assert!(start("release:dsd").is_err());
    assert!(start(&format!("track:{}", "a".repeat(4096))).is_err());
}
#[test]
fn headers_keep_original_clock_exact_bits_and_a_separate_carrier_rate() {
    let value = header();
    let parsed = format(&value, "track:dsd").unwrap();
    assert_eq!(parsed.wire.source_rate(), 2822400);
    assert_eq!(parsed.wire.carrier_rate(), 176400);
    assert_eq!(parsed.frames(), 176401);
    assert_eq!(parsed.position_samples, 16);
    assert_eq!(parsed.duration_ms(), 1000);
    assert_eq!(parsed.position_ms(), 0);
    for (key, bad) in [
        ("encoding", json!("f32le")),
        ("sample_rate", json!(2822400)),
        ("channels", json!(6)),
        ("position_samples", json!(1)),
        ("source_samples", json!(u64::MAX)),
        ("duration_ms", json!(999)),
        ("position_ms", json!(1)),
    ] {
        let mut broken = value.clone();
        broken[key] = bad;
        assert!(format(&broken, "track:dsd").is_err(), "{key}");
    }
    assert!(format(&value, "track:other").is_err());
    let mut eof = value;
    eof["position_samples"] = eof["source_samples"].clone();
    eof["position_ms"] = eof["duration_ms"].clone();
    assert_eq!(format(&eof, "track:dsd").unwrap().frames(), 0);
}
#[test]
fn dsd_words_never_pass_through_float_or_change_their_bits() {
    let words = payload(&[0x01, 0x80, 0xff, 0x7f], 2).unwrap();
    assert_eq!(
        words.iter().map(|word| word.0).collect::<Vec<_>>(),
        [0x8001, 0x7fff]
    );
    for bytes in [vec![], vec![1], vec![1, 2], vec![0; 32772]] {
        assert!(payload(&bytes, 2).is_err());
    }
    assert_eq!(payload(&[1, 2], 1).unwrap()[0].0, 0x0201);
}
#[test]
fn dop_endpoint_requires_a_separate_explicit_native_selector() {
    assert_eq!(
        device("@dop/coreaudio:fixture").unwrap(),
        "coreaudio:fixture"
    );
    for id in ["", "coreaudio:fixture", "@dop/", "@dop/ space", "@dop/id\n"] {
        assert!(device(id).is_err(), "{id:?}");
    }
}

#[test]
fn original_device_bounds_preserve_pcm_compatibility_and_utf8_native_ids() {
    for prefix in ["coreaudio:", "wasapi:", "alsa:"] {
        assert!(device(&format!("@dop/{prefix}{}", "é".repeat(2048))).is_ok());
        assert!(device(&format!("@dop/{prefix}{}", "é".repeat(2049))).is_err());
        for raw in ["", " name", "name ", "name\n"] {
            assert!(device(&format!("@dop/{prefix}{raw}")).is_err());
        }
    }
    assert!(super::super::valid_device(
        Policy::WithoutEffects,
        &"x".repeat(2048)
    ));
    assert!(!super::super::valid_device(
        Policy::WithoutEffects,
        &"x".repeat(2049)
    ));
    assert!(!super::super::valid_device(
        Policy::WithoutEffects,
        "@dop/coreaudio:x"
    ));
}

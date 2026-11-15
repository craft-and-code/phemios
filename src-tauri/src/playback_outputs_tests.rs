use super::*;
use serde_json::json;

#[test]
fn discovery_keeps_hqplayer_available_as_a_separate_mode_from_each_native_transport() {
    for (policy, id, flag) in [
        ("without-effects", "coreaudio:duet", "default"),
        ("dsp", "coreaudio:duet", "default"),
        ("dop", "@dop/coreaudio:duet", "dop"),
        ("bit-perfect", "@integer/coreaudio:duet", "integer"),
    ] {
        let hardware = json!({"id": id, "name": "Duet", (flag): true});
        let actual = discover_outputs(
            policy,
            || true,
            |discovered| {
                assert_eq!(discovered, policy);
                Ok(json!([hardware]))
            },
        )
        .unwrap();
        assert_eq!(
            actual,
            json!([hardware, {"id": "@hqplayer", "name": "HQPlayer", "default": false}]),
            "{policy}"
        );
        let disconnected = discover_outputs(policy, || false, |_| Ok(json!([hardware]))).unwrap();
        assert_eq!(disconnected, json!([hardware]));
    }
}

#[test]
fn hqplayer_requires_a_software_mode_and_refuses_unsupported_start_options() {
    for policy in ["dop", "bit-perfect", "unknown"] {
        assert!(
            validate_hqplayer_start(policy, false, false).is_err(),
            "{policy}"
        );
    }
    for policy in ["without-effects", "dsp"] {
        assert!(validate_hqplayer_start(policy, false, false).is_ok());
        assert!(validate_hqplayer_start(policy, true, false).is_err());
        assert!(validate_hqplayer_start(policy, false, true).is_err());
    }
}

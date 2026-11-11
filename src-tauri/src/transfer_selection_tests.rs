use super::*;
use serde_json::json;

#[test]
fn copy_preview_accepts_only_a_complete_ordered_partition_of_selected_and_unchecked_tracks() {
    let expected = ["track:one", "track:two", "track:three"];
    let answer = json!({"items":[{"reference":"track:one"},{"reference":"track:three"}],"omitted_references":["track:two"]});
    assert_eq!(
        selected_rows(&answer, &expected, false).unwrap(),
        vec![0, 2]
    );
    assert_eq!(
        selected_rows(
            &json!({"items":[],"omitted_references":expected}),
            &expected,
            false
        )
        .unwrap(),
        Vec::<usize>::new()
    );
    for bad in [
        json!({"items":[],"omitted_references":[]}),
        json!({"items":[{"reference":"track:three"},{"reference":"track:one"}],"omitted_references":["track:two"]}),
        json!({"items":[{"reference":"track:one"}],"omitted_references":["track:two","track:two"]}),
        json!({"items":[],"omitted_references":["track:unknown"]}),
        json!({"items":[{"reference":"track:one"},{"reference":"track:two"},{"reference":"track:three"}]}),
    ] {
        assert!(selected_rows(&bad, &expected, false).is_err(), "{bad}");
    }
}

#[test]
fn explicit_copy_inclusion_requires_every_original_and_refuses_server_omissions() {
    let expected = ["track:one", "track:two"];
    let all = json!({"items":[{"reference":"track:one"},{"reference":"track:two"}]});
    assert_eq!(selected_rows(&all, &expected, true).unwrap(), vec![0, 1]);
    assert!(
        selected_rows(
            &json!({"items":[{"reference":"track:one"}],"omitted_references":["track:two"]}),
            &expected,
            true
        )
        .is_err()
    );
    assert!(selected_rows(&all, &expected, false).is_err());
}

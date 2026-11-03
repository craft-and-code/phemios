use super::*;
#[test]
fn resume_retains_position_and_a_permutation_with_duplicate_track_occurrences() {
    let resume = ResumeStart {
        position_ms: 123_456,
        order: vec![2, 0, 1],
        shuffled: true,
    };
    assert!(resume.validate(3, 0).is_ok());
    assert_eq!(resume.position_ms, 123_456);
}
#[test]
fn invalid_resume_is_refused_before_output_replacement() {
    for (order, total, index) in [
        (vec![0, 0], 2, 0),
        (vec![0, 2], 2, 0),
        (vec![0], 2, 0),
        (vec![], 0, 0),
        (vec![0], 1, 1),
    ] {
        assert!(
            ResumeStart {
                position_ms: 0,
                order,
                shuffled: false
            }
            .validate(total, index)
            .is_err()
        );
    }
    assert!(
        ResumeStart {
            position_ms: u64::MAX,
            order: vec![0],
            shuffled: false
        }
        .validate(1, 0)
        .is_err()
    );
}

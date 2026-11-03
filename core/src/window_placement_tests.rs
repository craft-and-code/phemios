use super::*;
#[test]
fn vanished_screens_are_recovered_and_logical_sizes_do_not_grow_with_dpi() {
    let p = Placement {
        x: -5000,
        y: 9000,
        width: 1280,
        height: 860,
        maximized: false,
    };
    let fitted = p.fit((0, 0, 2560, 1600), 2.0);
    assert_eq!(fitted.x, 0);
    assert!(fitted.y >= 0);
    assert!(fitted.width <= 1280);
    assert!(fitted.height <= 800);
    assert_eq!(fitted.fit((0, 0, 2560, 1600), 2.0), fitted);
    assert_eq!(Placement::parse(&fitted.json()).unwrap(), fitted);
    for raw in [
        json!({}),
        json!({"version":1,"x":0,"y":0,"width":2,"height":860,"maximized":false}),
        json!({"version":1,"x":0,"y":0,"width":1280,"height":860,"maximized":"yes"}),
    ] {
        assert!(Placement::parse(&raw).is_err());
    }
}

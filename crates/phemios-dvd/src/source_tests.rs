use super::*;
fn root() -> PathBuf {
    let path = std::env::temp_dir().join(format!(
        "phemios-dvd-source-{}-{:?}",
        std::process::id(),
        std::thread::current().id()
    ));
    std::fs::create_dir_all(&path).unwrap();
    path
}
#[test]
fn folder_accepts_video_ts_or_parent_without_importing_files() {
    let root = root();
    let video = root.join("VIDEO_TS");
    std::fs::create_dir_all(&video).unwrap();
    std::fs::write(video.join("VIDEO_TS.IFO"), []).unwrap();
    let a = Source::open(&root, SourceKind::Folder).unwrap();
    let b = Source::open(&video, SourceKind::Disc).unwrap();
    assert_eq!(a.path, b.path);
    assert!(
        a.location()
            .unwrap()
            .to_str()
            .unwrap()
            .starts_with("dvdnav:///")
    );
    assert!(video.join("VIDEO_TS.IFO").is_file());
    std::fs::remove_dir_all(root).unwrap();
}
#[test]
fn invalid_sources_and_url_looking_paths_are_refused() {
    let root = root();
    assert!(Source::open(&root, SourceKind::Folder).is_err());
    let file = root.join("not-a-dvd.mp4");
    std::fs::write(&file, []).unwrap();
    assert!(Source::open(&file, SourceKind::Iso).is_err());
    assert!(
        Source::open(
            Path::new("https://example.invalid/disc.iso"),
            SourceKind::Iso
        )
        .is_err()
    );
    std::fs::remove_dir_all(root).unwrap();
}
#[test]
fn iso_paths_escape_url_separators() {
    let root = root();
    let file = root.join("DVD #1?.ISO");
    std::fs::write(&file, []).unwrap();
    let source = Source::open(&file, SourceKind::Iso).unwrap();
    let location = source.location().unwrap();
    let url = location.to_str().unwrap();
    assert!(url.contains("%23"));
    assert!(url.contains("%3F"));
    assert!(!url.contains('#'));
    std::fs::remove_dir_all(root).unwrap();
}

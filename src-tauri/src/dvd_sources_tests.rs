use super::*;
struct Folder(std::path::PathBuf);
impl Drop for Folder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}
fn source() -> (Folder, Source) {
    let root = std::env::temp_dir().join(format!(
        "phemios-dvd-choices-{}",
        selection_token().expect("random fixture")
    ));
    let folder = root.join("VIDEO_TS");
    std::fs::create_dir_all(&folder).expect("DVD directory");
    std::fs::write(folder.join("VIDEO_TS.IFO"), b"DVDVIDEO-VMG").expect("DVD metadata");
    let source = Source::open(&root, SourceKind::Folder).expect("DVD source");
    (Folder(root), source)
}
#[test]
fn retained_file_is_private_stable_and_survives_inventory_refresh() {
    let (_root, source) = source();
    let mut catalogue = Catalogue::default();
    let id = catalogue
        .remember("account-a", source.clone(), None)
        .expect("remember");
    assert_eq!(
        catalogue
            .remember("account-a", source.clone(), None)
            .expect("repeat"),
        id
    );
    let json = catalogue
        .refresh("account-a", &[], vec![])
        .expect("inventory");
    assert_eq!(json.as_array().expect("array").len(), 1);
    assert_eq!(json[0]["id"], id);
    assert_eq!(json[0]["kind"], "folder");
    assert_eq!(json[0]["ready"], true);
    assert!(
        !json
            .to_string()
            .contains(&source.path().to_string_lossy().to_string())
    );
    assert!(catalogue.get("account-b", &id).is_err());
    catalogue
        .refresh("account-b", &[], vec![])
        .expect("new account");
    assert!(catalogue.get("account-a", &id).is_err());
}
#[test]
fn replacing_or_closing_a_file_retires_only_that_choice() {
    let (_a, a) = source();
    let (_b, b) = source();
    let mut catalogue = Catalogue::default();
    let old = catalogue
        .remember("account", a.clone(), None)
        .expect("first");
    let next = catalogue
        .remember("account", b.clone(), None)
        .expect("second");
    assert_ne!(old, next);
    assert!(catalogue.get("account", &old).is_err());
    catalogue.forget("retired-account", b.path());
    assert!(catalogue.get("account", &next).is_ok());
    catalogue.forget("account", a.path());
    assert!(catalogue.get("account", &next).is_ok());
    catalogue.forget("account", b.path());
    assert!(catalogue.get("account", &next).is_err());
}
#[test]
fn optical_device_aliases_preserve_reader_identity() {
    assert_eq!(device("/dev/rdisk5"), device("disk5s0"));
    assert_ne!(device("disk5s0"), device("disk50"));
    assert_eq!(device("\\\\.\\D:"), device("D:\\"));
    assert_ne!(device("/dev/sr0"), device("/dev/sr1"));
}

/// A Blu-ray folder with one two-minute programme.
fn bluray() -> (Folder, Source) {
    let root = std::env::temp_dir().join(format!(
        "phemios-bluray-choices-{}",
        selection_token().expect("random fixture")
    ));
    let folder = root.join("BDMV");
    for name in ["PLAYLIST", "STREAM", "CLIPINF"] {
        std::fs::create_dir_all(folder.join(name)).expect("Blu-ray directory");
    }
    let end = 2 * 60 * 45_000_u32;
    let mut item = b"00001M2TS\0\x01\0\0\0\0\0".to_vec();
    item.extend(end.to_be_bytes());
    item.resize(32 + 16, 0);
    let mut list = vec![0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, item.len() as u8];
    list.extend(item);
    let mut playlist = b"MPLS0200".to_vec();
    playlist.extend(40_u32.to_be_bytes());
    playlist.extend((40 + list.len() as u32).to_be_bytes());
    playlist.resize(40, 0);
    playlist.extend(list);
    playlist.extend([0; 6]);
    std::fs::write(folder.join("PLAYLIST/00000.mpls"), playlist).expect("playlist");
    let mut clip = b"HDMV0200\0\0\0\x28".to_vec();
    clip.resize(40, 0);
    clip.extend([0, 0, 0, 22, 0, 1, 0, 0, 0, 0, 1, 0, 0x10, 0x01]);
    clip.extend([0; 8]);
    clip.extend(end.to_be_bytes());
    std::fs::write(folder.join("CLIPINF/00001.clpi"), clip).expect("clip description");
    let mut packet = [0; 192];
    packet[4] = 0x47;
    std::fs::write(folder.join("STREAM/00001.m2ts"), packet.repeat(32)).expect("clip");
    let source = Source::open(&root, SourceKind::Bluray).expect("Blu-ray source");
    (Folder(root), source)
}
#[test]
fn dvd_and_bluray_folders_keep_separate_choices() {
    let (_dvd, dvd) = source();
    let (_first, first) = bluray();
    let (_second, second) = bluray();
    let mut catalogue = Catalogue::default();
    let kept = catalogue.remember("account", dvd, None).expect("DVD");
    let old = catalogue.remember("account", first, None).expect("first");
    let next = catalogue.remember("account", second, None).expect("second");
    assert!(catalogue.get("account", &kept).is_ok());
    assert!(catalogue.get("account", &old).is_err());
    let json = catalogue.get("account", &next).expect("next").json();
    assert_eq!(
        (&json["kind"], &json["ready"]),
        (&json!("bluray"), &json!(true))
    );
}
#[test]
fn an_unopened_bluray_lists_its_programmes_without_a_path() {
    let (root, source) = bluray();
    let value = super::super::idle_selection("token", &source);
    assert_eq!(value["media"]["status"], "idle");
    assert_eq!(value["media"]["programmes"], json!([120_000]));
    assert_eq!(value["media"]["durationMs"], 120_000);
    assert_eq!(value["media"]["name"], json!(source.name));
    let parent = root
        .0
        .parent()
        .expect("parent")
        .to_string_lossy()
        .to_string();
    assert!(!value.to_string().contains(&parent));
}

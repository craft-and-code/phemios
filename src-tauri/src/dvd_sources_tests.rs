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

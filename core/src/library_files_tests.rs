use super::*;
#[test]
fn a_server_path_cannot_become_an_arbitrary_local_target() {
    let root = std::env::temp_dir().join(format!("phemios-library-file-{}", std::process::id()));
    fs::create_dir_all(&root).unwrap();
    let root = root.canonicalize().unwrap();
    fs::write(root.join("booklet.pdf"), b"fixture").unwrap();
    assert!(
        admit(
            std::slice::from_ref(&root),
            &root,
            &root.join("booklet.pdf")
        )
        .is_ok()
    );
    assert!(admit(&[], &root, &root.join("booklet.pdf")).is_err());
    assert!(admit(std::slice::from_ref(&root), &root, Path::new("../secret")).is_err());
    #[cfg(unix)]
    {
        std::os::unix::fs::symlink(root.join("booklet.pdf"), root.join("link.pdf")).unwrap();
        assert!(admit(std::slice::from_ref(&root), &root, &root.join("link.pdf")).is_err());
    }
    fs::remove_dir_all(root).unwrap();
}

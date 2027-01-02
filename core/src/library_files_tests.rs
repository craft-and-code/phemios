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

#[cfg(any(target_os = "macos", target_os = "windows"))]
#[test]
fn system_folder_actions_open_contents_while_file_actions_select_the_file() {
    let root = std::env::temp_dir().join(format!("phemios-system-folder-{}", std::process::id()));
    std::fs::create_dir_all(&root).unwrap();
    let file = root.join("notes.txt");
    std::fs::write(&file, b"notes").unwrap();
    let folder_args = system_command(&root, true, false)
        .unwrap()
        .get_args()
        .map(|s| s.to_string_lossy().into_owned())
        .collect::<Vec<_>>();
    let file_args = system_command(&file, true, true)
        .unwrap()
        .get_args()
        .map(|s| s.to_string_lossy().into_owned())
        .collect::<Vec<_>>();
    assert!(
        folder_args
            .iter()
            .all(|s| s != "-R" && !s.starts_with("/select,"))
    );
    assert!(
        file_args
            .iter()
            .any(|s| s == "-R" || s.starts_with("/select,"))
    );
    assert!(folder_args.iter().any(|s| s == root.to_str().unwrap()));
    assert!(system_command(&root, true, true).is_err());
    std::fs::remove_dir_all(root).unwrap();
}

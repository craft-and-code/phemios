use super::labels;

#[test]
fn each_interface_language_names_the_menus_and_their_actions() {
    let english = labels(false);
    assert_eq!((english.edit, english.window), ("Edit", "Window"));
    assert_eq!((english.copy, english.quit), ("Copy", "Quit Phémios"));
    let french = labels(true);
    assert_eq!((french.edit, french.window), ("Édition", "Fenêtre"));
    assert_eq!((french.copy, french.quit), ("Copier", "Quitter Phémios"));
}

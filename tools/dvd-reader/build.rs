fn main() {
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/controls.m");
        println!("cargo:rustc-link-lib=framework=AppKit");
        cc::Build::new()
            .file("src/controls.m")
            .flag("-fobjc-arc")
            .flag("-Wall")
            .compile("phemios_dvd_controls");
    }
    tauri_build::build()
}

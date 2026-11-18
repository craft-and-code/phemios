fn main() {
    println!("cargo:rerun-if-changed=binaries/versions.json");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/media_keys.m");
        for framework in ["ApplicationServices", "MediaPlayer"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
        cc::Build::new()
            .file("src/media_keys.m")
            .flag("-fobjc-arc")
            .compile("phemios_media_keys");
    }
    tauri_build::build()
}

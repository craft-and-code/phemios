fn main() {
    println!("cargo:rerun-if-changed=binaries/versions.json");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        println!("cargo:rerun-if-changed=src/media_keys.m");
        println!("cargo:rerun-if-changed=src/airplay.m");
        for framework in ["ApplicationServices", "MediaPlayer", "CoreAudio"] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
        cc::Build::new()
            .file("src/media_keys.m")
            .file("src/airplay.m")
            .flag("-fobjc-arc")
            .compile("phemios_media_keys");
    }
    tauri_build::build()
}

fn main() {
    println!("cargo:rerun-if-changed=binaries/versions.json");
    if std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("macos") {
        #[cfg(feature = "video-gstreamer")]
        if let Ok(sdk) = pkg_config::Config::new()
            .cargo_metadata(false)
            .probe("gstreamer-1.0")
        {
            for library in sdk.link_paths {
                println!("cargo:rustc-link-arg=-Wl,-rpath,{}", library.display());
            }
        }
        println!("cargo:rerun-if-changed=src/media_keys.m");
        println!("cargo:rerun-if-changed=src/airplay.m");
        println!("cargo:rerun-if-changed=src/recognition.m");
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ShazamKit");
        for framework in [
            "ApplicationServices",
            "MediaPlayer",
            "CoreAudio",
            "AVFoundation",
            "AppKit",
        ] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
        cc::Build::new()
            .file("src/media_keys.m")
            .file("src/airplay.m")
            .file("src/recognition.m")
            .flag("-fobjc-arc")
            .compile("phemios_media_keys");
    }
    tauri_build::build()
}

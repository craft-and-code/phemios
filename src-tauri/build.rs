fn main() {
    println!("cargo:rerun-if-changed=binaries/versions.json");
    for file in [
        "src/media_frame_bootstrap.js",
        "../src/library/media-pcm-worklet.js",
        "../src/library/media-capture-client.js",
    ] {
        println!("cargo:rerun-if-changed={file}");
    }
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
        println!("cargo:rerun-if-changed=src/presentation.m");
        println!("cargo:rerun-if-changed=src/presentation_audio.h");
        println!("cargo:rerun-if-changed=src/presentation_pcm.h");
        println!("cargo:rerun-if-changed=src/presentation_flac.h");
        println!("cargo:rerun-if-changed=src/media_audio.h");
        println!("cargo:rerun-if-changed=src/presentation_processes.h");
        println!("cargo:rerun-if-changed=src/recognition.m");
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ShazamKit");
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,ScreenCaptureKit");
        println!("cargo:rustc-link-arg=-Wl,-weak_framework,UniformTypeIdentifiers");
        for framework in [
            "ApplicationServices",
            "MediaPlayer",
            "CoreAudio",
            "AVFoundation",
            "AVKit",
            "CoreMedia",
            "CoreVideo",
            "CoreImage",
            "CoreGraphics",
            "WebKit",
            "AudioToolbox",
            "AppKit",
        ] {
            println!("cargo:rustc-link-lib=framework={framework}");
        }
        cc::Build::new()
            .file("src/media_keys.m")
            .file("src/airplay.m")
            .file("src/presentation.m")
            .file("src/recognition.m")
            .flag("-fobjc-arc")
            .compile("phemios_media_keys");
    }
    tauri_build::build()
}

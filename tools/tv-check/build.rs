use std::{env, path::PathBuf, process::Command};
fn main() {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("macos") {
        return;
    }
    let architecture = env::var("CARGO_CFG_TARGET_ARCH").unwrap_or_default();
    let architecture = if architecture == "aarch64" {
        "arm64"
    } else {
        "x86_64"
    };
    let out = PathBuf::from(env::var_os("OUT_DIR").expect("Cargo output directory"));
    let object = out.join("host.o");
    assert!(
        Command::new("xcrun")
            .args([
                "clang",
                "-fobjc-arc",
                "-arch",
                architecture,
                "-mmacosx-version-min=14.2",
                "-Wall",
                "-Wextra",
                "-Werror",
                "-c",
                "src/host.m",
                "-o"
            ])
            .arg(&object)
            .status()
            .unwrap()
            .success()
    );
    assert!(
        Command::new("ar")
            .arg("crs")
            .arg(out.join("libtv_host.a"))
            .arg(object)
            .status()
            .unwrap()
            .success()
    );
    println!("cargo:rustc-link-search=native={}", out.display());
    println!("cargo:rustc-link-lib=static=tv_host");
    for name in [
        "AppKit",
        "ScreenCaptureKit",
        "AVFoundation",
        "AVKit",
        "CoreImage",
        "CoreGraphics",
        "WebKit",
        "AudioToolbox",
        "CoreAudio",
        "UniformTypeIdentifiers",
        "CoreMedia",
        "CoreVideo",
    ] {
        println!("cargo:rustc-link-lib=framework={name}");
    }
    println!("cargo:rerun-if-changed=src/host.m");
    println!("cargo:rerun-if-changed=../../src-tauri/src/presentation.m");
    println!("cargo:rerun-if-changed=../../src-tauri/src/presentation_audio.h");
    println!("cargo:rerun-if-changed=../../src-tauri/src/presentation_pcm.h");
    println!("cargo:rerun-if-changed=../../src-tauri/src/presentation_flac.h");
    println!("cargo:rerun-if-changed=../../src-tauri/src/presentation_processes.h");
}

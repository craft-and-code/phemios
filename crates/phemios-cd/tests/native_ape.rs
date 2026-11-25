//! The native CUE/APE route must run with no decoder executable on PATH.
use phemios_cd::Library;
use std::{path::PathBuf, process::Command};
#[test]
fn cue_ape_without_external_decoders() {
    if std::env::var_os("PHEMIOS_NATIVE_APE_CHILD").is_none() {
        let output = Command::new(std::env::current_exe().unwrap())
            .args([
                "--exact",
                "cue_ape_without_external_decoders",
                "--nocapture",
            ])
            .env("PATH", "")
            .env("PHEMIOS_NATIVE_APE_CHILD", "1")
            .output()
            .unwrap();
        assert!(
            output.status.success(),
            "{}{}",
            String::from_utf8_lossy(&output.stdout),
            String::from_utf8_lossy(&output.stderr)
        );
        return;
    }
    let root = std::env::temp_dir().join(format!("phemios-cue-no-tools-{}", std::process::id()));
    std::fs::create_dir(&root).unwrap();
    for (name, total) in [
        ("ramp.ape", 132300),
        ("silence-3950.ape", 882000),
        ("silence-3970.ape", 882000),
    ] {
        std::fs::copy(
            PathBuf::from(env!("CARGO_MANIFEST_DIR"))
                .join("tests/fixtures")
                .join(name),
            root.join("disc.ape"),
        )
        .unwrap();
        std::fs::write(
        root.join("disc.cue"),
        "FILE disc.ape APE\nTRACK 01 AUDIO\nINDEX 01 00:00:00\nTRACK 02 AUDIO\nINDEX 01 00:01:00",
    )
    .unwrap();
        let mut library = Library::default();
        library.open_image(&root.join("disc.cue")).unwrap();
        let disc = library.snapshot()[0].disc.as_ref().unwrap().clone();
        let mut frames = 0;
        for track in [1, 2] {
            disc.with_stream(
                track,
                || true,
                |reader| {
                    while let Some(chunk) = reader.next_chunk()? {
                        for frame in chunk.frames() {
                            let sample = if name == "ramp.ape" {
                                (frames % 30001) as i16 - 15000
                            } else {
                                0
                            };
                            assert_eq!(
                                frame,
                                [f64::from(sample) / 32768., -f64::from(sample) / 32768.]
                            );
                            frames += 1;
                        }
                    }
                    reader.seek(1)?;
                    assert!(reader.next_chunk()?.is_some());
                    Ok(())
                },
            )
            .unwrap();
        }
        assert_eq!(frames, total);
        drop(disc);
        drop(library);
    }
    std::fs::remove_dir_all(root).unwrap();
}

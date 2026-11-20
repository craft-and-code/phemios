use super::*;
use profiles::prelude::DiscovererStreamInfoExt;

#[test]
fn conversion_rejects_replaced_truncated_and_oversized_ranges() {
    let reply = |bounds| {
        Response::builder()
            .status(206)
            .header(header::CONTENT_RANGE, bounds)
            .body(vec![1, 2, 3])
            .unwrap()
    };
    assert_eq!(
        staged_range(&reply("bytes 0-2/3"), 0, None).unwrap(),
        (3, 3)
    );
    assert!(staged_range(&reply("bytes 0-2/3"), 0, Some(4)).is_err());
    assert!(staged_range(&reply("bytes 0-2/4"), 0, None).is_err());
    assert!(staged_range(&reply("bytes 0-2/3"), 1, None).is_err());
    assert!(staged_range(&reply("bytes 0-2/2000000000"), 0, None).is_err());
    assert_eq!(
        local_range(&HeaderValue::from_static("bytes=3-"), 10),
        Some((3, 7))
    );
    assert_eq!(
        local_range(&HeaderValue::from_static("bytes=-3"), 10),
        Some((7, 3))
    );
    assert_eq!(
        local_range(&HeaderValue::from_static("bytes=10-12"), 10),
        None
    );
}

#[test]
fn prepares_multiple_containers_with_audio_and_retires_the_temporary_copy() {
    gst::init().unwrap();
    let dir = tempfile::tempdir().unwrap();
    for (name, mux, video, audio) in [
        ("clip.webm", "webmmux", "vp8enc deadline=1", "vorbisenc"),
        ("clip.mkv", "matroskamux", "vp8enc deadline=1", "vorbisenc"),
        ("clip.avi", "avimux", "jpegenc", "lamemp3enc"),
        (
            "clip.mov",
            "qtmux",
            "jpegenc",
            "lamemp3enc ! mpegaudioparse",
        ),
        ("clip.ogv", "oggmux", "theoraenc", "vorbisenc"),
    ] {
        let source = dir.path().join(name);
        fixture(&source, mux, video, audio);
        let bytes = fs::read(&source).unwrap();
        let preview = prepare(
            || Ok(()),
            |_| {
                Ok(Response::builder()
                    .status(206)
                    .header(
                        header::CONTENT_RANGE,
                        format!("bytes 0-{}/{}", bytes.len() - 1, bytes.len()),
                    )
                    .body(bytes.clone())
                    .unwrap())
            },
        )
        .unwrap_or_else(|failure| panic!("{name}: {failure}"));
        let scratch = preview.dir.path().to_path_buf();
        assert!(!scratch.join("source").exists());
        let header = preview
            .read(&HeaderValue::from_static("bytes=0-31"))
            .unwrap();
        assert_eq!(header.status(), 206);
        assert_eq!(header.headers()[header::CONTENT_TYPE], "video/mp4");
        assert_eq!(&header.body()[4..8], b"ftyp");
        let url = gst::glib::filename_to_uri(scratch.join("playback.mp4"), None).unwrap();
        let info = profiles::Discoverer::new(gst::ClockTime::from_seconds(10))
            .unwrap()
            .discover_uri(&url)
            .unwrap();
        assert_eq!(
            info.video_streams()[0]
                .caps()
                .unwrap()
                .structure(0)
                .unwrap()
                .name(),
            "video/x-h264"
        );
        let audio = info.audio_streams()[0].caps().unwrap();
        let format = audio.structure(0).unwrap();
        assert_eq!(format.name(), "audio/mpeg");
        assert_eq!(format.get::<i32>("mpegversion").unwrap(), 4);
        drop(preview);
        assert!(!scratch.exists());
        assert_eq!(fs::read(source).unwrap(), bytes);
    }
}

fn fixture(path: &Path, mux: &str, video: &str, audio: &str) {
    let pipeline = gst::parse::launch(&format!(
        "{mux} name=container ! filesink name=fixture \
        videotestsrc num-buffers=15 ! video/x-raw,width=160,height=96,framerate=30/1 ! {video} ! queue ! container. \
        audiotestsrc num-buffers=26 ! audioconvert ! audioresample ! {audio} ! queue ! container."
    )).unwrap().downcast::<gst::Pipeline>().unwrap();
    pipeline
        .by_name("fixture")
        .unwrap()
        .set_property("location", path.to_str().unwrap());
    pipeline.set_state(gst::State::Playing).unwrap();
    let message = pipeline.bus().unwrap().timed_pop_filtered(
        gst::ClockTime::from_seconds(10),
        &[gst::MessageType::Eos, gst::MessageType::Error],
    );
    pipeline.set_state(gst::State::Null).unwrap();
    let message = message.unwrap();
    assert!(
        matches!(message.view(), gst::MessageView::Eos(_)),
        "{message:?}"
    );
}

//! Produce a seekable temporary MP4 from a private copy of an admitted video.
use gstreamer as gst;
use gstreamer::prelude::*;
use gstreamer_pbutils as profiles;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::http::{HeaderValue, Response, StatusCode, header};
use tempfile::TempDir;

const CHUNK: u64 = 2 * 1024 * 1024;
const LIMIT: u64 = 1024 * 1024 * 1024;
const SCRATCH: &str = "Impossible de préparer un fichier vidéo temporaire.";
const INCOMPLETE: &str = "Les données vidéo d’Aède sont incomplètes.";
const DECODE: &str = "GStreamer ne peut pas convertir cette vidéo. Vérifiez les codecs installés.";

pub(super) struct Preview {
    dir: TempDir,
    size: u64,
}

/// Stage bounded ranges without exposing session credentials to GStreamer or the WebView.
pub(super) fn prepare(
    current: impl Fn() -> Result<(), String>,
    fetch: impl Fn(&HeaderValue) -> Result<Response<Vec<u8>>, String>,
) -> Result<Preview, String> {
    let dir = tempfile::Builder::new()
        .prefix("phemios-video-")
        .tempdir()
        .map_err(|_| SCRATCH)?;
    let input = dir.path().join("source");
    let output = dir.path().join("playback.mp4");
    let mut file = File::create_new(&input).map_err(|_| SCRATCH)?;
    let mut offset = 0_u64;
    let mut size = None;
    loop {
        current()?;
        let range = HeaderValue::from_str(&format!("bytes={offset}-{}", offset + CHUNK - 1))
            .map_err(|_| INCOMPLETE)?;
        let response = fetch(&range)?;
        let (expected, count) = staged_range(&response, offset, size)?;
        size = Some(expected);
        file.write_all(response.body()).map_err(|_| SCRATCH)?;
        offset += count;
        if offset == expected {
            break;
        }
    }
    drop(file);
    transcode(&input, &output, &current)?;
    let size = fs::metadata(output).map_err(|_| SCRATCH)?.len();
    if size == 0 || size > LIMIT {
        return Err(SCRATCH.into());
    }
    fs::remove_file(input).map_err(|_| SCRATCH)?;
    current()?;
    Ok(Preview { dir, size })
}

fn staged_range(
    response: &Response<Vec<u8>>,
    offset: u64,
    size: Option<u64>,
) -> Result<(u64, u64), String> {
    let (bounds, total) = response
        .headers()
        .get(header::CONTENT_RANGE)
        .and_then(|range| range.to_str().ok())
        .and_then(|range| range.strip_prefix("bytes "))
        .and_then(|range| range.split_once('/'))
        .ok_or(INCOMPLETE)?;
    let (first, last) = bounds.split_once('-').ok_or(INCOMPLETE)?;
    let total: u64 = total.parse().map_err(|_| INCOMPLETE)?;
    if total > LIMIT {
        return Err("Cette vidéo dépasse la limite de 1 Gio pour la conversion.".into());
    }
    let count = total.checked_sub(offset).ok_or(INCOMPLETE)?.min(CHUNK);
    if count == 0
        || size.is_some_and(|size| size != total)
        || response.status() != StatusCode::PARTIAL_CONTENT
        || response.body().len() as u64 != count
        || first.parse::<u64>() != Ok(offset)
        || last.parse::<u64>() != Ok(offset + count - 1)
    {
        return Err(INCOMPLETE.into());
    }
    Ok((total, count))
}

impl Preview {
    pub(super) fn read(&self, range: &HeaderValue) -> Result<Response<Vec<u8>>, String> {
        let mut reply = Response::builder()
            .header(header::CONTENT_TYPE, "video/mp4")
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CACHE_CONTROL, "no-store")
            .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff");
        let bytes = if let Some((offset, length)) = local_range(range, self.size) {
            let mut file = File::open(self.dir.path().join("playback.mp4")).map_err(|_| SCRATCH)?;
            file.seek(SeekFrom::Start(offset)).map_err(|_| SCRATCH)?;
            let mut bytes = vec![0; length as usize];
            file.read_exact(&mut bytes).map_err(|_| SCRATCH)?;
            reply = reply.status(StatusCode::PARTIAL_CONTENT).header(
                header::CONTENT_RANGE,
                format!("bytes {offset}-{}/{}", offset + length - 1, self.size),
            );
            bytes
        } else {
            reply = reply
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{}", self.size));
            Vec::new()
        };
        reply
            .header(header::CONTENT_LENGTH, bytes.len())
            .body(bytes)
            .map_err(|_| SCRATCH.into())
    }
}

fn local_range(range: &HeaderValue, size: u64) -> Option<(u64, u64)> {
    let (start, end) = range
        .to_str()
        .ok()?
        .strip_prefix("bytes=")?
        .split_once('-')?;
    let number = |text: &str| {
        text.bytes()
            .all(|byte| byte.is_ascii_digit())
            .then(|| text.parse::<u64>().ok())
            .flatten()
    };
    if start.is_empty() {
        let length = number(end)?.min(size).min(CHUNK);
        return (length > 0).then(|| (size - length, length));
    }
    let start = number(start)?;
    let last = if end.is_empty() {
        size.checked_sub(1)?
    } else {
        number(end)?.min(size.checked_sub(1)?)
    };
    let length = last.checked_sub(start)?.saturating_add(1).min(CHUNK);
    Some((start, length))
}

fn transcode(
    input: &Path,
    output: &Path,
    current: &impl Fn() -> Result<(), String>,
) -> Result<(), String> {
    gst::init().map_err(|_| "GStreamer est indisponible.")?;
    let input = input.to_str().ok_or(SCRATCH)?;
    let output_path = output.to_str().ok_or(SCRATCH)?;
    let pipeline = gst::Pipeline::new();
    // A local filesrc supplies admitted bytes. Decodebin never receives a caller-provided URI.
    let source = gst::ElementFactory::make("filesrc")
        .property("location", input)
        .build()
        .map_err(|_| DECODE)?;
    let decode = gst::ElementFactory::make("decodebin")
        .build()
        .map_err(|_| DECODE)?;
    let video_caps = gst::Caps::builder("video/x-h264")
        .field("profile", "main")
        .build();
    let audio_caps = gst::Caps::builder("audio/mpeg")
        .field("mpegversion", 4_i32)
        .build();
    let mp4 = gst::Caps::builder("video/quicktime")
        .field("variant", "iso")
        .build();
    let profile = profiles::EncodingContainerProfile::builder(&mp4)
        .add_profile(profiles::EncodingVideoProfile::builder(&video_caps).build())
        .add_profile(profiles::EncodingAudioProfile::builder(&audio_caps).build())
        .build();
    let encode = gst::ElementFactory::make("encodebin")
        .property("profile", &profile)
        .build()
        .map_err(|_| DECODE)?;
    let sink = gst::ElementFactory::make("filesink")
        .property("location", output_path)
        .property("sync", false)
        .build()
        .map_err(|_| DECODE)?;
    pipeline
        .add_many([&source, &decode, &encode, &sink])
        .map_err(|_| DECODE)?;
    // VideoToolbox can omit presentation timestamps on reordered frames of short clips.
    pipeline.connect_deep_element_added(|_, _, element| {
        if element.factory().is_some_and(|factory| {
            matches!(factory.name().as_str(), "vtenc_h264" | "vtenc_h264_hw")
        }) {
            element.set_property("allow-frame-reordering", false);
        }
    });
    source.link(&decode).map_err(|_| DECODE)?;
    encode.link(&sink).map_err(|_| DECODE)?;
    let selected = std::sync::Arc::new(Mutex::new([false; 2]));
    let linked = selected.clone();
    decode.connect_pad_added(move |_, pad| {
        let caps = pad.current_caps().unwrap_or_else(|| pad.query_caps(None));
        let Some(info) = caps.structure(0) else {
            return;
        };
        let (index, template) = match info.name().as_str() {
            "video/x-raw" => (0, "video_%u"),
            "audio/x-raw" => (1, "audio_%u"),
            _ => return,
        };
        if let Ok(mut tracks) = linked.lock()
            && !tracks[index]
            && let Some(target) = encode.request_pad_simple(template)
        {
            tracks[index] = pad.link(&target).is_ok();
            if !tracks[index] {
                encode.release_request_pad(&target);
            }
        }
    });
    let bus = pipeline.bus().ok_or(DECODE)?;
    let result = (|| {
        pipeline
            .set_state(gst::State::Playing)
            .map_err(|_| DECODE)?;
        let started = Instant::now();
        loop {
            current()?;
            if started.elapsed() > Duration::from_secs(20 * 60)
                || fs::metadata(output).is_ok_and(|info| info.len() > LIMIT)
            {
                return Err("La préparation de cette vidéo a dépassé sa limite.".into());
            }
            let Some(message) = bus.timed_pop_filtered(
                gst::ClockTime::from_mseconds(100),
                &[gst::MessageType::Eos, gst::MessageType::Error],
            ) else {
                continue;
            };
            if matches!(message.view(), gst::MessageView::Eos(_))
                && selected.lock().map_err(|_| DECODE)?[0]
            {
                return Ok(());
            }
            return Err(DECODE.into());
        }
    })();
    let stopped = pipeline.set_state(gst::State::Null).map_err(|_| DECODE);
    result.and(stopped.map(|_| ()).map_err(String::from))
}

#[cfg(test)]
#[path = "album_video_gstreamer_tests.rs"]
mod tests;

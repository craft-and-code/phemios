//! Optional title probe for an already resolved public radio stream.
use crate::podcast::{PublicResolver, feed_address};
use serde_json::Value;
use std::io::{self, Read};
use std::time::{Duration, SystemTime, UNIX_EPOCH};
use ureq::unversioned::transport::DefaultConnector;
use url::Url;

const MAX_INTERVAL: usize = 128 * 1024;

fn icy_title(reader: &mut impl Read, interval: usize) -> io::Result<Option<String>> {
    if !(1..=MAX_INTERVAL).contains(&interval) {
        return Ok(None);
    }
    let mut audio = vec![0; interval];
    // Some stations emit an empty block before repeating the current title.
    for _ in 0..4 {
        reader.read_exact(&mut audio)?;
        let mut length = [0];
        reader.read_exact(&mut length)?;
        let mut block = vec![0; usize::from(length[0]) * 16];
        reader.read_exact(&mut block)?;
        if block.is_empty() {
            continue;
        }
        let payload = block.split(|byte| *byte == 0).next().unwrap_or_default();
        let text = match std::str::from_utf8(payload) {
            Ok(value) => std::borrow::Cow::Borrowed(value),
            Err(_) => {
                std::borrow::Cow::Owned(payload.iter().map(|byte| char::from(*byte)).collect())
            }
        };
        // Delimit on quote + semicolon so apostrophes inside song names survive.
        if let Some((title, _)) = text
            .split_once("StreamTitle='")
            .and_then(|(_, rest)| rest.split_once("';"))
            && let Some(title) = track_text(title)
        {
            return Ok(Some(title));
        }
    }
    Ok(None)
}

/// Read ICY text on an independent, short-lived public connection without decoding audio.
pub fn radio_stream_title(address: &str) -> Option<String> {
    let uri = feed_address(address).ok()?;
    let config = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(8)))
        .max_redirects(3)
        .proxy(None)
        .build();
    let agent = ureq::Agent::with_parts(config, DefaultConnector::default(), PublicResolver);
    let mut reply = agent
        .get(uri)
        .header("Icy-MetaData", "1")
        .header("Accept-Encoding", "identity")
        .header("User-Agent", concat!("Phemios/", env!("CARGO_PKG_VERSION")))
        .call()
        .ok()?;
    if !reply.status().is_success() {
        return None;
    }
    let interval = reply
        .headers()
        .get("icy-metaint")?
        .to_str()
        .ok()?
        .parse()
        .ok()?;
    icy_title(&mut reply.body_mut().as_reader(), interval)
        .ok()
        .flatten()
}

/// Current title and optional broadcast facts. ICY retains the station’s raw title.
pub struct RadioTrack {
    /// Broadcast title or original ICY label.
    pub title: String,
    /// Performer when given as a separate field.
    pub artist: Option<String>,
    /// Album when the provider identifies it.
    pub album: Option<String>,
    /// Full track duration in seconds when declared.
    pub duration_seconds: Option<u64>,
    /// Attribution for the metadata source.
    pub source: &'static str,
}

fn azuracast_endpoint(stream: &Url) -> Option<(Url, &str)> {
    feed_address(stream.as_str()).ok()?;
    let mut segments = stream.path_segments()?;
    if segments.next()? != "listen" {
        return None;
    }
    let shortcode = segments.next()?;
    if !(1..=80).contains(&shortcode.len())
        || !shortcode
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"_-".contains(&byte))
        || segments.next()?.is_empty()
    {
        return None;
    }
    let mut endpoint = stream.join(&format!("/api/nowplaying/{shortcode}")).ok()?;
    endpoint.set_query(None);
    Some((endpoint, shortcode))
}

fn track_text(value: &str) -> Option<String> {
    let text: String = value
        .trim()
        .chars()
        .filter(|c| !c.is_control())
        .take(512)
        .collect();
    (!text.trim().is_empty()).then_some(text)
}

fn azuracast_track(bytes: &[u8], stream: &Url, shortcode: &str, now: u64) -> Option<RadioTrack> {
    let broadcast: Value = serde_json::from_slice(bytes).ok()?;
    let station = &broadcast["station"];
    let current = &broadcast["now_playing"];
    let played_at = current["played_at"].as_u64()?;
    let duration = current["duration"]
        .as_f64()
        .filter(|seconds| (1.0..=86_400.0).contains(seconds))
        .map(|seconds| seconds.round() as u64);
    if broadcast["is_online"].as_bool() != Some(true)
        || station["shortcode"].as_str() != Some(shortcode)
        || played_at == 0
        || played_at > now.saturating_add(30)
        || now.saturating_sub(played_at) > duration.unwrap_or(900).saturating_add(30)
    {
        return None;
    }
    let matching_stream = std::iter::once(&station["listen_url"])
        .chain(
            station["mounts"]
                .as_array()
                .into_iter()
                .flatten()
                .map(|mount| &mount["url"]),
        )
        .filter_map(Value::as_str)
        .filter_map(|address| Url::parse(address).ok())
        .any(|address| address.origin() == stream.origin() && address.path() == stream.path());
    if !matching_stream {
        return None;
    }
    let song = &current["song"];
    Some(RadioTrack {
        title: track_text(song["title"].as_str()?)?,
        artist: song["artist"].as_str().and_then(track_text),
        album: song["album"].as_str().and_then(track_text),
        duration_seconds: duration,
        source: "azuracast",
    })
}

fn read_azuracast(address: &str) -> Option<RadioTrack> {
    let stream = Url::parse(address).ok()?;
    let (endpoint, shortcode) = azuracast_endpoint(&stream)?;
    let config = ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(3)))
        .max_redirects(0)
        .proxy(None)
        .build();
    let agent = ureq::Agent::with_parts(config, DefaultConnector::default(), PublicResolver);
    let mut reply = agent
        .get(endpoint.as_str())
        .header("User-Agent", concat!("Phemios/", env!("CARGO_PKG_VERSION")))
        .header("Accept", "application/json")
        .call()
        .ok()?;
    if !reply.status().is_success() {
        return None;
    }
    let bytes = reply
        .body_mut()
        .with_config()
        .limit(128 * 1024)
        .read_to_vec()
        .ok()?;
    let now = SystemTime::now().duration_since(UNIX_EPOCH).ok()?.as_secs();
    azuracast_track(&bytes, &stream, shortcode, now)
}

/// Read the public AzuraCast station API for a verified mount, falling back to ICY text.
pub fn radio_current_track(address: &str) -> Option<RadioTrack> {
    read_azuracast(address).or_else(|| {
        Some(RadioTrack {
            title: radio_stream_title(address)?,
            artist: None,
            album: None,
            duration_seconds: None,
            source: "icy",
        })
    })
}

#[cfg(test)]
#[path = "now_playing_tests.rs"]
mod tests;

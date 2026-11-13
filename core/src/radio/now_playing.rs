//! Optional title probe for an already resolved public radio stream.
use crate::podcast::{PublicResolver, feed_address};
use std::io::{self, Read};
use std::time::Duration;
use ureq::unversioned::transport::DefaultConnector;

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
        {
            let title: String = title
                .trim()
                .chars()
                .filter(|c| !c.is_control())
                .take(512)
                .collect();
            if !title.trim().is_empty() {
                return Ok(Some(title));
            }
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

#[cfg(test)]
#[path = "now_playing_tests.rs"]
mod tests;

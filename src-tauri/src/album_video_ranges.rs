//! Coalesce the tiny MP4 header reads issued by WebKit into bounded, short-lived blocks.
use std::collections::VecDeque;
use std::sync::Mutex;
use std::time::{Duration, Instant};
use tauri::http::{HeaderValue, Response, StatusCode, header};

const BLOCK_SIZE: u64 = 128 * 1024;
const FRESHNESS: Duration = Duration::from_secs(1);
const INVALID: &str = "Réponse vidéo Aède invalide.";

#[derive(Default)]
pub(super) struct RangeCache(Mutex<VecDeque<Block>>);

struct Block {
    start: u64,
    total: u64,
    bytes: Vec<u8>,
    mime: HeaderValue,
    checked: Instant,
}

impl RangeCache {
    pub(super) fn read(
        &self,
        requested: &HeaderValue,
        fetch: impl FnOnce(&HeaderValue) -> Result<Response<Vec<u8>>, String>,
    ) -> Result<Response<Vec<u8>>, String> {
        let Some((start, end)) = contained_range(requested) else {
            return fetch(requested);
        };
        let block_start = start - start % BLOCK_SIZE;
        let mut blocks = self.0.lock().map_err(|_| "Lecteur vidéo indisponible.")?;
        // Recheck upstream after the short probe burst. Cached bytes never outlive the grant.
        blocks.retain(|block| block.checked.elapsed() < FRESHNESS);
        if let Some(block) = blocks.iter().find(|block| block.start == block_start) {
            return block.response(start, end);
        }
        let block_end = block_start.saturating_add(BLOCK_SIZE - 1);
        let range = HeaderValue::from_str(&format!("bytes={block_start}-{block_end}"))
            .map_err(|_| INVALID)?;
        let response = fetch(&range)?;
        if response.status() != StatusCode::PARTIAL_CONTENT {
            return Ok(response);
        }
        let block = Block::from_response(response, block_start)?;
        let reply = block.response(start, end)?;
        if blocks.len() == 2 {
            blocks.pop_front();
        }
        blocks.push_back(block);
        Ok(reply)
    }
}

fn contained_range(value: &HeaderValue) -> Option<(u64, u64)> {
    let (start, end) = value
        .to_str()
        .ok()?
        .strip_prefix("bytes=")?
        .split_once('-')?;
    if !start.bytes().chain(end.bytes()).all(|b| b.is_ascii_digit()) {
        return None;
    }
    let start: u64 = start.parse().ok()?;
    let end: u64 = end.parse().ok()?;
    (start <= end && start / BLOCK_SIZE == end / BLOCK_SIZE).then_some((start, end))
}

impl Block {
    fn from_response(response: Response<Vec<u8>>, start: u64) -> Result<Self, String> {
        let apparent = response
            .headers()
            .get(header::CONTENT_RANGE)
            .and_then(|value| value.to_str().ok())
            .and_then(|range| range.strip_prefix("bytes "))
            .and_then(|range| range.split_once('/'));
        let (range, total) = apparent.ok_or(INVALID)?;
        let (first, last) = range.split_once('-').ok_or(INVALID)?;
        let total: u64 = total.parse().map_err(|_| INVALID)?;
        let length = total.checked_sub(start).ok_or(INVALID)?.min(BLOCK_SIZE);
        if length == 0
            || length != response.body().len() as u64
            || first.parse::<u64>() != Ok(start)
            || last.parse::<u64>() != Ok(start + length - 1)
        {
            return Err(INVALID.into());
        }
        Ok(Self {
            start,
            total,
            mime: response
                .headers()
                .get(header::CONTENT_TYPE)
                .cloned()
                .ok_or(INVALID)?,
            bytes: response.into_body(),
            checked: Instant::now(),
        })
    }

    fn response(&self, start: u64, end: u64) -> Result<Response<Vec<u8>>, String> {
        let response = Response::builder()
            .header(header::CONTENT_TYPE, &self.mime)
            .header(header::ACCEPT_RANGES, "bytes")
            .header(header::CACHE_CONTROL, "no-store")
            .header(header::X_CONTENT_TYPE_OPTIONS, "nosniff");
        let response = if start >= self.total {
            response
                .status(StatusCode::RANGE_NOT_SATISFIABLE)
                .header(header::CONTENT_RANGE, format!("bytes */{}", self.total))
                .header(header::CONTENT_LENGTH, "0")
                .body(Vec::new())
        } else {
            let end = end.min(self.total - 1);
            let first = (start - self.start) as usize;
            let last = (end - self.start) as usize;
            let bytes = self.bytes.get(first..=last).ok_or(INVALID)?;
            response
                .status(StatusCode::PARTIAL_CONTENT)
                .header(
                    header::CONTENT_RANGE,
                    format!("bytes {start}-{end}/{}", self.total),
                )
                .header(header::CONTENT_LENGTH, bytes.len())
                .body(bytes.to_vec())
        };
        response.map_err(|_| INVALID.into())
    }
}

#[cfg(test)]
#[path = "album_video_ranges_tests.rs"]
mod tests;

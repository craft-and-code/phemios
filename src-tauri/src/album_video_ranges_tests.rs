use super::*;
use std::cell::Cell;

#[test]
fn webkit_tiny_ranges_reuse_a_bounded_block_and_keep_exact_http_headers() {
    let cache = RangeCache::default();
    let fetched = Cell::new(0);
    let fetch = |range: &HeaderValue| {
        assert_eq!(range, "bytes=0-131071");
        fetched.set(fetched.get() + 1);
        Ok(Response::builder()
            .status(206)
            .header(header::CONTENT_RANGE, "bytes 0-63/64")
            .header(header::CONTENT_TYPE, "video/webm")
            .body((0..64).collect())
            .unwrap())
    };
    for offset in 0..63 {
        let range = HeaderValue::from_str(&format!("bytes={offset}-{}", offset + 1)).unwrap();
        let reply = cache.read(&range, fetch).unwrap();
        assert_eq!(reply.status(), 206);
        assert_eq!(reply.headers()[header::CONTENT_TYPE], "video/webm");
        assert_eq!(
            reply.headers()[header::CONTENT_RANGE],
            format!("bytes {offset}-{}/64", offset + 1)
        );
        assert_eq!(reply.body(), &[offset, offset + 1]);
    }
    let reply = cache
        .read(&HeaderValue::from_static("bytes=64-127"), fetch)
        .unwrap();
    assert_eq!(reply.status(), 416);
    assert_eq!(reply.headers()[header::CONTENT_RANGE], "bytes */64");
    assert_eq!(fetched.get(), 1);

    cache.0.lock().unwrap()[0].checked -= FRESHNESS;
    cache
        .read(&HeaderValue::from_static("bytes=0-1"), fetch)
        .unwrap();
    assert_eq!(fetched.get(), 2);
}

#[test]
fn open_suffix_and_cross_block_ranges_preserve_the_requested_seek() {
    let cache = RangeCache::default();
    for value in ["bytes=0-", "bytes=-100", "bytes=131070-131074"] {
        let requested = HeaderValue::from_static(value);
        cache
            .read(&requested, |actual| {
                assert_eq!(actual, &requested);
                Ok(Response::new(Vec::new()))
            })
            .unwrap();
    }
}

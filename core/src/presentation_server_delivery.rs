//! Session-scoped HTTP observations. Requests and body writes are counted separately.
use std::sync::Mutex;

/// GET requests and completed response bodies for one type of HLS resource.
#[derive(Debug, Default, Clone, Copy, serde::Deserialize, serde::Serialize)]
pub struct ResourceGets {
    /// Number of admitted GET requests, including unavailable resources.
    pub requested: u64,
    /// Number of complete bodies written successfully to the socket.
    pub sent: u64,
}

/// One bounded HTTP summary with no request text, URLs or peer identities.
#[derive(Debug, Default, Clone, Copy, serde::Deserialize, serde::Serialize)]
pub struct DeliveryReport {
    /// The entry playlist.
    pub index: ResourceGets,
    /// The child media playlist declared by the Cast entry playlist.
    pub variant: ResourceGets,
    /// The decoder initialization resource.
    pub init: ResourceGets,
    /// All timed media fragments together.
    pub fragments: ResourceGets,
    /// Admitted HEAD requests.
    pub head: u64,
    /// Admitted OPTIONS preflights.
    pub options: u64,
    /// Admitted resources that could not be supplied (404).
    pub missing: u64,
    /// Connections or requests rejected before a resource was opened.
    pub rejected: u64,
    /// Socket errors accepting, reading or writing a request.
    pub io_errors: u64,
    /// GET requests for admitted resources carrying a Range header.
    #[serde(default)]
    pub range_requests: u64,
    /// Largest source fragment opened for a GET.
    #[serde(default)]
    pub max_fragment_bytes: u64,
    /// Fragment bytes accepted by the socket, including incomplete bodies.
    #[serde(default)]
    pub fragment_bytes_written: u64,
    /// Response body writes that exhausted the socket timeout.
    #[serde(default)]
    pub write_timeouts: u64,
    /// Socket operations reporting a peer disconnect or reset.
    #[serde(default)]
    pub disconnects: u64,
}

impl DeliveryReport {
    // Callers have already admitted the exact resource name before counting a GET.
    pub(super) fn resource_mut(&mut self, name: &str) -> &mut ResourceGets {
        match name {
            "index.m3u8" => &mut self.index,
            "stream.m3u8" | "audio.m3u8" => &mut self.variant,
            "init.mp4" | "audio-init.mp4" => &mut self.init,
            name if name.starts_with("init-") && name.ends_with(".mp4") => &mut self.init,
            _ => &mut self.fragments,
        }
    }
}

/// Shared observations for a single listener, including after the listener retires.
#[derive(Default)]
pub struct PresentationDelivery(Mutex<DeliveryReport>);

impl PresentationDelivery {
    /// Take a consistent copy without holding the counter lock during socket I/O.
    pub fn snapshot(&self) -> DeliveryReport {
        *self.0.lock().unwrap_or_else(|e| e.into_inner())
    }

    /// True after an entry playlist body has been written successfully.
    pub fn playlist_sent(&self) -> bool {
        self.snapshot().index.sent > 0
    }

    /// True after a media fragment body has been written successfully.
    pub fn segment_sent(&self) -> bool {
        self.snapshot().fragments.sent > 0
    }

    pub(super) fn record(&self, update: impl FnOnce(&mut DeliveryReport)) {
        update(&mut self.0.lock().unwrap_or_else(|e| e.into_inner()));
    }
}

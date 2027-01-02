//! Bounded HTTP client for one explicit Aède authority; sessions stay in memory.
use serde_json::{Value, json};
use std::sync::{Arc, Mutex};
use std::time::{Duration, Instant};
#[path = "network_errors.rs"]
mod errors;
#[path = "network_parental.rs"]
mod parental;
#[path = "network_request.rs"]
mod request;
#[path = "network_snapshot.rs"]
mod snapshot;
#[path = "network_tls.rs"]
mod tls;

const JSON_LIMIT: u64 = 16 * 1024 * 1024;
/// Trusted native session; never serialize or log this value.
#[derive(Clone)]
pub struct Client {
    album_dsp: bool,
    native_album_normalization: bool,
    native_album_normalization_reuse: bool,
    agent: ureq::Agent,
    server: String,
    token: String,
    account: Value,
    artwork_parental: Arc<Mutex<Option<(Instant, Value)>>>,
    playback_tls: Option<Arc<rustls::ClientConfig>>,
}
/// Reject insecure remote login, URL credentials, redirects and embedded queries.
pub fn server_address(value: &str) -> Result<String, String> {
    let value = value.trim().trim_end_matches('/');
    let uri: value_uri::Uri = value.parse().map_err(|_| "Adresse de serveur invalide.")?;
    let authority = uri.authority().ok_or("Adresse de serveur invalide.")?;
    let host = uri.host().ok_or("Adresse de serveur invalide.")?;
    let scheme = uri.scheme_str().ok_or("Adresse de serveur invalide.")?;
    if authority.as_str().contains('@')
        || uri.query().is_some()
        || uri.path() != "/"
        || value.contains('#')
        || !matches!(scheme, "http" | "https")
    {
        return Err(
            "Utilisez une adresse HTTP/HTTPS sans identifiants, chemin ni paramètres.".into(),
        );
    }
    let loopback = host == "localhost"
        || host == "[::1]"
        || host
            .parse::<std::net::IpAddr>()
            .is_ok_and(|address| address.is_loopback());
    if scheme == "http" && !loopback {
        return Err("Un serveur distant nécessite HTTPS.".into());
    }
    Ok(value.into())
}
// Reuse the HTTP parser shipped by ureq rather than a second URL parser.
mod value_uri {
    pub use ureq::http::Uri;
}
fn agent() -> ureq::Agent {
    ureq::Agent::config_builder()
        .timeout_global(Some(Duration::from_secs(30)))
        .max_redirects(0)
        .http_status_as_error(false)
        .build()
        .into()
}
pub(crate) fn failure(status: u16) -> String {
    match status {
        401 => "Session absente ou expirée. Reconnectez-vous.",
        403 => "Votre compte ne permet pas cette opération.",
        404 => "Service ou ressource indisponible sur ce serveur.",
        409 => "Les données ont changé ou sont occupées. Réessayez.",
        429 | 503 => "Aède est occupé. Réessayez dans quelques instants.",
        _ => "La requête Aède a échoué.",
    }
    .into()
}
fn bytes(mut response: ureq::http::Response<ureq::Body>, limit: u64) -> Result<Vec<u8>, String> {
    let status = response.status().as_u16();
    if !(200..300).contains(&status) {
        let detail = response
            .body_mut()
            .with_config()
            .limit(8192)
            .read_to_vec()
            .ok()
            .and_then(|bytes| serde_json::from_slice(&bytes).ok());
        return Err(errors::request_failure(
            status,
            "GET",
            "",
            false,
            detail.as_ref(),
        ));
    }
    response
        .body_mut()
        .with_config()
        .limit(limit)
        .read_to_vec()
        .map_err(|_| "Réponse Aède trop grande ou interrompue.".into())
}
/// The WebSocket upgrade shares safe HTTP diagnostics, never remote free text.
pub(crate) fn playback_failure(status: u16, detail: Option<&Value>, code: Option<&str>) -> String {
    if let Some(message) = errors::busy_failure(status, code) {
        return message.into();
    }
    errors::request_failure(status, "GET", "/api/me/v1/playback", false, detail)
}
fn decode(data: &[u8]) -> Result<Value, String> {
    if data.is_empty() {
        return Ok(Value::Null);
    }
    serde_json::from_slice(data).map_err(|_| "Réponse JSON Aède invalide.".into())
}
impl Client {
    pub(crate) fn playback_credentials(&self) -> (&str, &str) {
        (&self.server, &self.token)
    }
    /// Authenticate only against the selected authority. Passwords are not retained.
    pub fn login(server: &str, username: &str, password: &str) -> Result<Self, String> {
        Self::authenticate(server, username, password, agent(), None)
    }
    fn authenticate(
        server: &str,
        username: &str,
        password: &str,
        agent: ureq::Agent,
        playback_tls: Option<Arc<rustls::ClientConfig>>,
    ) -> Result<Self, String> {
        let server = server_address(server)?;
        if username.trim().is_empty()
            || username.len() > 128
            || password.is_empty()
            || password.len() > 1024
        {
            return Err("Identifiants invalides.".into());
        }
        let data = json!({"username":username,"password":password}).to_string();
        let began = Instant::now();
        let response = agent
            .post(format!("{server}/api/auth/v1/session"))
            .header("Content-Type", "application/json")
            .send(data.as_bytes());
        crate::diagnostics::http(
            "POST",
            "/api/auth/v1/session",
            response
                .as_ref()
                .ok()
                .map(|response| response.status().as_u16()),
            response.as_ref().err().map(|_| "transport_error"),
            began.elapsed(),
        );
        let response = response.map_err(|_| "Impossible de joindre Aède.".to_string())?;
        let answer = decode(&bytes(response, 64 * 1024)?)?;
        let token = answer["token"]
            .as_str()
            .filter(|value| value.len() == 64 && value.bytes().all(|b| b.is_ascii_hexdigit()))
            .ok_or("Session Aède invalide.")?
            .to_owned();
        let account = answer["account"].clone();
        if !account.is_object() || account["id"].as_str().is_none() {
            return Err("Compte Aède invalide.".into());
        }
        Ok(Self {
            native_album_normalization_reuse: match answer.get("native_album_normalization_reuse") {
                None => false,
                Some(value) => value.as_bool().ok_or("Capacités audio Aède invalides.")?,
            },
            native_album_normalization: match answer.get("native_album_normalization") {
                None => false,
                Some(value) => value.as_bool().ok_or("Capacités audio Aède invalides.")?,
            },
            album_dsp: match answer.get("album_dsp_profiles") {
                None => false,
                Some(value) => value.as_bool().ok_or("Capacités audio Aède invalides.")?,
            },
            agent,
            server,
            token,
            account,
            artwork_parental: Arc::default(),
            playback_tls,
        })
    }
    pub(crate) fn album_dsp_supported(&self) -> bool {
        self.album_dsp
    }
    pub(crate) fn native_album_normalization_supported(&self) -> bool {
        self.native_album_normalization
    }
    pub(crate) fn native_album_normalization_reuse_supported(&self) -> bool {
        self.native_album_normalization_reuse
    }
    /// Compare native session identity without exposing its bearer credential.
    pub fn same_session(&self, other: &Self) -> bool {
        self.server == other.server && self.token == other.token
    }
    pub(crate) fn playback_connector(&self) -> Option<tungstenite::Connector> {
        self.playback_tls
            .as_ref()
            .map(|tls| tungstenite::Connector::Rustls(tls.clone()))
    }
    /// Public account metadata excludes the bearer credential.
    pub fn account(&self) -> Value {
        json!({"account":self.account,"server":self.server})
    }
    /// Fetch only catalog-selected local artwork, never an external image URL.
    pub fn artwork(&self, reference: &str, kind: &str) -> Result<Vec<u8>, String> {
        self.artwork_admitted(reference, kind, || Ok(()))
    }
    /// Admit each artwork attempt to its captured native session, including busy retries.
    pub fn artwork_admitted(
        &self,
        reference: &str,
        kind: &str,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Vec<u8>, String> {
        self.catalogue_artwork(reference, kind, false, current)
    }

    /// Fetch the exact source image for a full-window viewer, without a thumbnail size.
    pub fn original_artwork_admitted(
        &self,
        reference: &str,
        kind: &str,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Vec<u8>, String> {
        self.catalogue_artwork(reference, kind, true, current)
    }

    fn catalogue_artwork(
        &self,
        reference: &str,
        kind: &str,
        original: bool,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Vec<u8>, String> {
        // A temporary analysis image always uses the live, session-checked
        // original-image path. Never persist it in the offline artwork cache.
        let preview = original && kind == "spectrum-preview" && reference.starts_with("track:");
        if reference.len() > 16 * 1024
            || !preview
                && !matches!(
                    kind,
                    "cover"
                        | "banner"
                        | "background"
                        | "portrait"
                        | "logo"
                        | "spectrum"
                        | "contributor-portrait"
                )
        {
            return Err("Image non prise en charge.".into());
        }
        let size = (!original).then_some({
            if matches!(kind, "cover" | "portrait" | "logo" | "contributor-portrait") {
                "512"
            } else {
                "1920"
            }
        });
        self.read_artwork(reference, kind, size, &current)
    }
    /// Read an unowned group's cached cover or explicitly request archive acquisition on Aède.
    /// Retain the session's TLS identity while allowing a longer per-request timeout.
    pub fn missing_cover(
        &self,
        artist: &str,
        group: &str,
        download: bool,
    ) -> Result<Vec<u8>, String> {
        if !artist.starts_with("artist:")
            || artist.len() > 4096
            || group.len() != 36
            || !group.bytes().enumerate().all(|(i, b)| {
                if [8, 13, 18, 23].contains(&i) {
                    b == b'-'
                } else {
                    b.is_ascii_hexdigit()
                }
            })
        {
            return Err("Album manquant Aède invalide.".into());
        }
        let url = format!("{}/api/me/v1/missing/cover", self.server);
        let response = if download {
            self.agent
                .post(url)
                .query("artist", artist)
                .query("release_group", group)
                .header("Authorization", format!("Bearer {}", self.token))
                .config()
                .timeout_global(Some(Duration::from_secs(60)))
                .build()
                .send_empty()
        } else {
            self.agent
                .get(url)
                .query("artist", artist)
                .query("release_group", group)
                .header("Authorization", format!("Bearer {}", self.token))
                .config()
                .timeout_global(Some(Duration::from_secs(60)))
                .build()
                .call()
        }
        .map_err(|_| "Image Aède inaccessible.".to_string())?;
        let data = bytes(response, 32 * 1024 * 1024)?;
        if !data.is_empty()
            && !data.starts_with(&[0xff, 0xd8, 0xff])
            && !data.starts_with(b"\x89PNG\r\n\x1a\n")
        {
            return Err("Format d’image Aède invalide.".into());
        }
        Ok(data)
    }
    /// Export a retained track spectrum at its original dimensions, without thumbnail rendering.
    pub fn spectrum_download(&self, reference: &str) -> Result<Vec<u8>, String> {
        self.spectrum_download_admitted(reference, || Ok(()))
    }
    /// Retire pending spectrum retries without publishing under a replacement session.
    pub fn spectrum_download_admitted(
        &self,
        reference: &str,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Vec<u8>, String> {
        if !reference.starts_with("track:") || reference.len() > 4096 {
            return Err("Référence de spectrogramme invalide.".into());
        }
        self.read_artwork(reference, "spectrum", None, &current)
    }
    /// Download a fresh authenticated album PDF under its opaque server identity.
    /// No caller-supplied path, redirect or cache credential is accepted.
    pub fn booklet_admitted(
        &self,
        reference: &str,
        id: &str,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Vec<u8>, String> {
        crate::cache::booklet_identity(reference, id)?;
        let response = request::read_response(
            || {
                self.agent
                    .get(format!("{}/api/v1/booklets", self.server))
                    .query("ref", reference)
                    .query("id", id)
                    .header("Authorization", format!("Bearer {}", self.token))
                    .call()
                    .map_err(|_| "Livret Aède inaccessible.".to_string())
            },
            &current,
        )?;
        let data = bytes(response, crate::cache::MAX_BOOKLET)?;
        current()?;
        crate::cache::booklet_pdf(&data)?;
        Ok(data)
    }
    /// Read one bounded original video range from the authenticated Aède connection.
    pub fn video_range_admitted(
        &self,
        reference: &str,
        id: &str,
        range: &ureq::http::HeaderValue,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<ureq::http::Response<Vec<u8>>, String> {
        if !reference.starts_with("release:")
            || reference.len() <= 8
            || reference.len() > 16 * 1024
            || reference.chars().any(char::is_control)
            || id.len() != 16
            || !id.bytes().all(|byte| byte.is_ascii_hexdigit())
        {
            return Err("Sélection vidéo invalide.".into());
        }
        let response = request::read_response(
            || {
                self.agent
                    .get(format!("{}/api/v1/album-videos", self.server))
                    .query("ref", reference)
                    .query("id", id)
                    .query("encoding", "binary")
                    .header("Range", range)
                    .header("Authorization", format!("Bearer {}", self.token))
                    .call()
                    .map_err(|_| "Vidéo Aède inaccessible.".to_string())
            },
            &current,
        )?;
        let status = response.status();
        let range = response.headers().get("Content-Range").cloned();
        let mime = response.headers().get("Content-Type").cloned();
        use ureq::http::StatusCode;
        let payload = match status {
            StatusCode::PARTIAL_CONTENT => bytes(response, 2 * 1024 * 1024)?,
            StatusCode::RANGE_NOT_SATISFIABLE => Vec::new(),
            _ => return Err(failure(status.as_u16())),
        };
        current()?;
        let range = range.ok_or("Réponse vidéo Aède invalide.")?;
        let mime = mime
            .filter(|value| {
                value
                    .to_str()
                    .ok()
                    .and_then(|text| text.strip_prefix("video/"))
                    .is_some_and(|kind| {
                        !kind.is_empty()
                            && kind.len() <= 40
                            && kind.bytes().all(|c| {
                                c.is_ascii_lowercase() || c.is_ascii_digit() || b"-.".contains(&c)
                            })
                    })
            })
            .ok_or("Format vidéo Aède invalide.")?;
        ureq::http::Response::builder()
            .status(status)
            .header("Content-Range", range)
            .header("Content-Length", payload.len())
            .header("Content-Type", mime)
            .header("Cache-Control", "no-store")
            .header("Accept-Ranges", "bytes")
            .header("X-Content-Type-Options", "nosniff")
            .body(payload)
            .map_err(|_| "Réponse vidéo Aède invalide.".into())
    }
    fn read_artwork(
        &self,
        reference: &str,
        kind: &str,
        size: Option<&str>,
        current: &impl Fn() -> Result<(), String>,
    ) -> Result<Vec<u8>, String> {
        let response = request::read_response(
            || {
                let mut request = self
                    .agent
                    .get(format!("{}/api/v1/artwork", self.server))
                    .query("ref", reference)
                    .query("kind", kind);
                if let Some(size) = size {
                    request = request.query("size", size);
                }
                request
                    .header("Authorization", format!("Bearer {}", self.token))
                    .call()
                    .map_err(|_| "Image Aède inaccessible.".to_string())
            },
            current,
        )?;
        let data = bytes(response, 32 * 1024 * 1024)?;
        current()?;
        if !data.starts_with(&[0xff, 0xd8, 0xff]) && !data.starts_with(b"\x89PNG\r\n\x1a\n") {
            return Err("Format d’image Aède invalide.".into());
        }
        Ok(data)
    }
}
/// Protect the application-owned principal on the managed-local source only.
/// Keep the bootstrap login name reserved when personal accounts are created or renamed.
pub fn personal_account_name(username: &str) -> Result<(), String> {
    if username.trim().is_empty() || username.trim().eq_ignore_ascii_case("phemios-local") {
        return Err("Choisissez un identifiant personnel pour votre compte administrateur.".into());
    }
    Ok(())
}

/// Server accounts remain governed by the selected server's own administration rules.
pub fn managed_account_request(method: &str, path: &str, username: &str) -> Result<(), String> {
    let managed = path
        .strip_prefix("/api/admin/v1/accounts/")
        .and_then(|suffix| suffix.split('/').next())
        .is_some_and(|name| name.eq_ignore_ascii_case("phemios-local"));
    if managed && method != "GET" {
        return Err("Le compte du moteur local est géré par Phémios.".into());
    }
    if username.eq_ignore_ascii_case("phemios-local")
        && method == "POST"
        && path == "/api/admin/v1/accounts"
    {
        return Err(
            "Initialisez votre compte administrateur avant de créer d’autres comptes.".into(),
        );
    }
    if path == "/api/auth/v1/password" && username.eq_ignore_ascii_case("phemios-local") {
        return Err("Le secret du moteur local est géré par Phémios.".into());
    }
    Ok(())
}

fn parental_account_path(path: &str) -> bool {
    path.strip_prefix("/api/admin/v1/accounts/")
        .and_then(|p| p.strip_suffix("/parental"))
        .is_some_and(|name| {
            !name.is_empty()
                && name.len() <= 64
                && name
                    .bytes()
                    .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
        })
}
fn allowed(method: &str, path: &str) -> bool {
    match method {
        "GET" => {
            matches!(
                path,
                "/api/auth/v1/session"
                    | "/api/v1/status"
                    | "/api/admin/v1/analysis/import"
                    | "/api/v1/library"
                    | "/api/v1/roots"
                    | "/api/admin/v1/accounts"
                    | "/api/admin/v1/tasks"
                    | "/api/admin/v1/source-review"
                    | "/api/admin/v1/library-tools/credits"
                    | "/api/admin/v1/library-tools/acoustid"
                    | "/api/admin/v1/library-tools/artist-merges"
                    | "/api/admin/v1/library-tools/disc-names"
                    | "/api/admin/v1/library-tools/film-chapters"
                    | "/api/admin/v1/library-tools/documents"
                    | "/api/me/v1/backup"
                    | "/api/admin/v1/library-tools/integrity"
                    | "/api/admin/v1/library-tools/forget"
                    | "/api/admin/v1/library-tools/integrity/duplicates"
                    | "/api/admin/v1/network-audio"
                    | "/api/v1/presentation/tracks"
                    | "/api/v1/presentation/edition-comparison"
                    | "/api/me/v1/presentation/track-discovery"
                    | "/api/me/v1/presentation/artist-discovery"
                    | "/api/v1/presentation/analysis"
                    | "/api/v1/presentation/artists"
                    | "/api/v1/presentation/facets"
                    | "/api/v1/presentation/albums"
                    | "/api/v1/presentation/playback"
                    | "/api/me/v1/presentation/playback"
                    | "/api/v1/stats"
                    | "/api/v1/doctor"
                    | "/api/v1/label-logos/missing"
                    | "/api/v1/artwork/missing"
                    | "/api/v1/analysis/report"
                    | "/api/v1/analysis/eac"
                    | "/api/v1/credit-audit"
                    | "/api/v1/music"
                    | "/api/v1/relations"
                    | "/api/v1/provenance"
                    | "/api/v1/album"
                    | "/api/v1/artist"
                    | "/api/v1/track"
                    | "/api/v1/lyrics"
                    | "/api/v1/booklets"
                    | "/api/v1/album-videos"
                    | "/api/v1/waveform"
                    | "/api/v1/query"
                    | "/api/v1/labels"
                    | "/api/v1/label"
                    | "/api/me/v1/missing"
                    | "/api/me/v1/parental"
                    | "/api/me/v1/annotation"
                    | "/api/me/v1/preferred-edition"
                    | "/api/me/v1/preferred-edition-covers"
                    | "/api/me/v1/reattachments"
                    | "/api/me/v1/relation-annotations"
                    | "/api/me/v1/annotations"
                    | "/api/me/v1/preferences"
                    | "/api/me/v1/radio-note"
                    | "/api/me/v1/physical-items"
                    | "/api/me/v1/physical-photo"
                    | "/api/me/v1/moods"
                    | "/api/me/v1/m3u"
                    | "/api/me/v1/m3u-files"
                    | "/api/me/v1/folders"
                    | "/api/me/v1/folders/content"
                    | "/api/me/v1/folders/artist-images"
                    | "/api/me/v1/collections"
                    | "/api/me/v1/collection"
                    | "/api/me/v1/collection/albums"
                    | "/api/me/v1/collection/members"
                    | "/api/me/v1/search"
                    | "/api/me/v1/global-search"
                    | "/api/me/v1/home-statistics"
                    | "/api/me/v1/listen-later"
                    | "/api/me/v1/achievements"
                    | "/api/me/v1/album-listening"
                    | "/api/me/v1/history"
            ) || task_path(path, false)
                || playlist_path(path)
                || library_playlist_path(path)
                || m3u_playback_path(path)
                || account_path(path, false)
                || parental_account_path(path)
                || subsonic_account_path(path, false)
        }
        "PUT" => {
            parental_account_path(path)
                || matches!(
                    path,
                    "/api/me/v1/annotation"
                        | "/api/me/v1/preferred-edition"
                        | "/api/admin/v1/artist-display"
                        | "/api/me/v1/relation-annotations"
                        | "/api/me/v1/radio-note"
                        | "/api/me/v1/moods"
                        | "/api/me/v1/collection"
                        | "/api/auth/v1/password"
                        | "/api/me/v1/missing"
                )
        }
        "PATCH" => {
            path == "/api/admin/v1/source-review"
                || path == "/api/me/v1/collection"
                || path == "/api/me/v1/preferences"
                || account_path(path, false)
        }
        "DELETE" => {
            account_path(path, true)
                || account_path(path, false)
                || subsonic_account_path(path, true)
                || matches!(
                    path,
                    "/api/auth/v1/session" | "/api/me/v1/collection" | "/api/me/v1/history"
                )
        }
        "POST" => {
            matches!(
                path,
                "/api/v1/presentation/biography-links"
                    | "/api/me/v1/reattachments"
                    | "/api/me/v1/physical-items"
                    | "/api/me/v1/physical-identify"
                    | "/api/me/v1/physical-price"
                    | "/api/me/v1/physical-cover"
                    | "/api/me/v1/achievements"
                    | "/api/me/v1/external-listening"
                    | "/api/me/v1/listen-later"
                    | "/api/me/v1/search/editor"
                    | "/api/me/v1/parental/lease"
                    | "/api/me/v1/background-priority"
                    | "/api/admin/v1/network-audio/discover"
                    | "/api/admin/v1/network-audio/inspect"
                    | "/api/admin/v1/network-audio/play"
                    | "/api/admin/v1/file-tags/pictures"
                    | "/api/admin/v1/file-tags/read"
                    | "/api/admin/v1/file-tags/write"
                    | "/api/admin/v1/file-tags/musicbrainz"
                    | "/api/admin/v1/file-tags/identify"
                    | "/api/admin/v1/network-audio/stop"
                    | "/api/admin/v1/mood-features"
                    | "/api/admin/v1/contributor-portrait"
                    | "/api/admin/v1/label-logo"
                    | "/api/admin/v1/artist-artwork"
                    | "/api/admin/v1/check"
                    | "/api/admin/v1/analyze"
                    | "/api/admin/v1/analysis/import"
                    | "/api/admin/v1/analysis/eac"
                    | "/api/admin/v1/library-tools/credits"
                    | "/api/admin/v1/library-tools/acoustid"
                    | "/api/admin/v1/library-tools/artist-merges"
                    | "/api/admin/v1/library-tools/disc-names"
                    | "/api/admin/v1/library-tools/film-chapters"
                    | "/api/admin/v1/library-tools/documents"
                    | "/api/me/v1/backup"
                    | "/api/admin/v1/library-tools/integrity"
                    | "/api/admin/v1/library-tools/forget"
                    | "/api/admin/v1/generate"
                    | "/api/admin/v1/spectrum"
                    | "/api/me/v1/m3u"
                    | "/api/me/v1/folders/playback"
                    | "/api/admin/v1/scan"
                    | "/api/admin/v1/fetch"
                    | "/api/admin/v1/fingerprint"
                    | "/api/admin/v1/lyrics"
                    | "/api/me/v1/exports/plan"
                    | "/api/admin/v1/accounts"
            ) || task_path(path, true)
                || subsonic_account_path(path, false)
        }
        _ => false,
    }
}
fn subsonic_account_path(path: &str, revoke: bool) -> bool {
    if revoke {
        let Some((account, key)) = path.rsplit_once('/') else {
            return false;
        };
        return key.len() == 64
            && key.bytes().all(|byte| byte.is_ascii_hexdigit())
            && subsonic_account_path(account, false);
    }
    path.strip_suffix("/subsonic")
        .is_some_and(|account| account_path(account, false))
}

fn task_path(path: &str, cancel: bool) -> bool {
    let Some(id) = path.strip_prefix("/api/admin/v1/tasks/") else {
        return false;
    };
    let id = if cancel {
        match id.strip_suffix("/cancel") {
            Some(id) => id,
            None => return false,
        }
    } else {
        id
    };
    !id.is_empty() && id.len() <= 20 && id.bytes().all(|b| b.is_ascii_digit())
}

#[cfg(test)]
#[path = "network_tests.rs"]
mod tests;

fn playlist_path(path: &str) -> bool {
    path.strip_prefix("/api/me/v1/m3u/playlist-")
        .is_some_and(|id| id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit()))
}

fn account_path(path: &str, sessions: bool) -> bool {
    let Some(name) = path.strip_prefix("/api/admin/v1/accounts/") else {
        return false;
    };
    let name = if sessions {
        match name.strip_suffix("/sessions") {
            Some(name) => name,
            None => return false,
        }
    } else {
        name
    };
    !name.is_empty()
        && name.len() <= 128
        && name
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_' | b'.'))
}

#[cfg(test)]
#[path = "network_test_support.rs"]
pub(crate) mod test_support;

fn library_playlist_path(path: &str) -> bool {
    path.strip_prefix("/api/me/v1/m3u-files/m3u-file-")
        .is_some_and(|id| id.len() == 64 && id.bytes().all(|b| b.is_ascii_hexdigit()))
}

fn m3u_playback_path(path: &str) -> bool {
    path.strip_suffix("/playback")
        .is_some_and(|base| playlist_path(base) || library_playlist_path(base))
}

#[path = "network_export.rs"]
mod exporter;

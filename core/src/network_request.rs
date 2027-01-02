//! Supported JSON transport and cancellable retries.
use super::*;
impl Client {
    /// Explicit supported JSON operations; never accept a second authority or arbitrary URL.
    pub fn request(
        &self,
        method: &str,
        path: &str,
        query: &[(&str, &str)],
        body: Option<&Value>,
    ) -> Result<Value, String> {
        self.request_admitted(method, path, query, body, || Ok(()))
    }
    /// Check admission before and after each HTTP attempt.
    /// Reads and explicitly idempotent writes may retry busy responses. An asynchronous
    /// scan only retries when Aède has refused it before queueing.
    /// Mutation bodies, bounded diagnostics and the original authority remain unchanged.
    pub fn request_admitted(
        &self,
        method: &str,
        path: &str,
        query: &[(&str, &str)],
        body: Option<&Value>,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Value, String> {
        self.request_context(method, path, query, body, current, false)
    }
    /// Explicit source-clock preparation shares JSON transport and bounded read admission.
    pub(crate) fn playback_track_admitted(
        &self,
        reference: &str,
        current: impl Fn() -> Result<(), String>,
    ) -> Result<Value, String> {
        self.request_context(
            "GET",
            "/api/v1/track",
            &[("ref", reference)],
            None,
            current,
            true,
        )
    }
    fn request_context(
        &self,
        method: &str,
        path: &str,
        query: &[(&str, &str)],
        body: Option<&Value>,
        current: impl Fn() -> Result<(), String>,
        playback_preparation: bool,
    ) -> Result<Value, String> {
        current()?;
        if !allowed(method, path) {
            return Err("Opération native non prise en charge.".into());
        }
        let retry_idempotent = method == "POST"
            && (matches!(
                path,
                "/api/me/v1/exports/plan" | "/api/v1/presentation/biography-links"
            ) || (path == "/api/me/v1/achievements"
                && body
                    .and_then(Value::as_object)
                    .is_some_and(|v| v.is_empty())))
            || (method == "PUT" && path == "/api/me/v1/missing");
        let retry_scan =
            method == "POST" && path == "/api/admin/v1/scan" && body.is_some_and(Value::is_object);
        let started = Instant::now();
        let url = format!("{}{}", self.server, path);
        let response = if method == "GET" {
            let send = |budget: Option<Duration>| {
                let mut request = self
                    .agent
                    .get(&url)
                    .header("Authorization", format!("Bearer {}", self.token));
                if playback_preparation {
                    request = request.header("x-aede-playback-preparation", "1");
                }
                for (key, value) in query {
                    request = request.query(key, value);
                }
                if let Some(remaining) = budget {
                    request = request.config().timeout_global(Some(remaining)).build();
                }
                let attempt = Instant::now();
                let response = request.call();
                crate::diagnostics::http(
                    method,
                    path,
                    response
                        .as_ref()
                        .ok()
                        .map(|response| response.status().as_u16()),
                    response.as_ref().err().map(|_| "transport_error"),
                    attempt.elapsed(),
                );
                response.map_err(|_| "Impossible de joindre Aède.".to_string())
            };
            if matches!(path, "/api/auth/v1/session" | "/api/me/v1/parental") {
                access_response(|budget| send(Some(budget)), &current)
            } else {
                read_response(|| send(None), &current).map(|response| (response, None))
            }
        } else if method == "DELETE" {
            let mut request = self
                .agent
                .delete(&url)
                .header("Authorization", format!("Bearer {}", self.token));
            for (key, value) in query {
                request = request.query(key, value);
            }
            // Forward explicit account confirmations; ordinary sign-out and key revocations stay bodyless.
            (if body.is_some() || path == "/api/me/v1/history" {
                let data = body.unwrap_or(&Value::Null).to_string();
                if data.len() > 1024 {
                    return Err("Confirmation trop grande.".into());
                }
                request
                    .force_send_body()
                    .header("Content-Type", "application/json")
                    .send(data.as_bytes())
            } else {
                request.call()
            })
            .map(|response| (response, None))
            .map_err(|_| "Impossible de joindre Aède.".to_string())
        } else {
            // Absence is an empty HTTP body, never JSON null (notably task Stop).
            let data = body.map(Value::to_string).unwrap_or_default();
            // Match the admitted endpoint envelopes; ordinary mutations retain their small cap.
            let limit = match (method, path) {
                ("POST", "/api/admin/v1/library-tools/documents" | "/api/me/v1/backup") => {
                    2 * crate::library_documents::MAX_DOCUMENT + 1024
                }
                ("POST", "/api/admin/v1/artist-artwork") => 4 * 8 * 1024 * 1024 + 16 * 1024,
                ("POST", "/api/admin/v1/label-logo") => 4 * 1024 * 1024 + 16 * 1024,
                ("POST", "/api/admin/v1/analysis/import") => 2 * 16 * 1024 * 1024 + 1024,
                ("POST", "/api/admin/v1/check") => 64 * 1024,
                (
                    "POST",
                    "/api/admin/v1/file-tags/read"
                    | "/api/admin/v1/file-tags/pictures"
                    | "/api/admin/v1/file-tags/write"
                    | "/api/admin/v1/file-tags/identify",
                ) => 1024 * 1024,
                ("POST", "/api/admin/v1/network-audio/play") => {
                    aede_audio::playback::MAX_PROFILE_BYTES + 1024 * 1024
                }
                ("PATCH", "/api/me/v1/collection") => 512 * 1024,
                ("POST", "/api/me/v1/physical-items") => 12 * 1024 * 1024 + 256 * 1024,
                _ => 16 * 1024,
            };
            if data.len() > limit {
                return Err("Requête trop grande.".into());
            }
            let send = || {
                let mut request = if method == "PATCH" {
                    self.agent.patch(&url)
                } else if method == "PUT" {
                    self.agent.put(&url)
                } else {
                    self.agent.post(&url)
                };
                if method == "POST"
                    && matches!(
                        path,
                        "/api/admin/v1/file-tags/read"
                            | "/api/admin/v1/file-tags/write"
                            | "/api/admin/v1/file-tags/identify"
                            | "/api/admin/v1/file-tags/pictures"
                            | "/api/admin/v1/library-tools/acoustid"
                    )
                {
                    // Packet/revision verification can read large originals; never retry a write.
                    request = request
                        .config()
                        .timeout_global(Some(Duration::from_secs(900)))
                        .build();
                }
                request = request
                    .header("Authorization", format!("Bearer {}", self.token))
                    .header("Content-Type", "application/json");
                for (key, value) in query {
                    request = request.query(key, value);
                }
                let attempt = Instant::now();
                let response = request.send(data.as_bytes());
                if retry_idempotent || retry_scan {
                    crate::diagnostics::http(
                        method,
                        path,
                        response.as_ref().ok().map(|r| r.status().as_u16()),
                        response.as_ref().err().map(|_| "transport_error"),
                        attempt.elapsed(),
                    );
                }
                response.map_err(|_| "Impossible de joindre Aède.".to_string())
            };
            // Missing-album PUTs set an absolute boolean; only busy HTTP replies are retried, never transport failures.
            if retry_idempotent {
                read_response(send, &current).map(|response| (response, None))
            } else if retry_scan {
                retry_when(
                    || {
                        let mut response = send()?;
                        current()?;
                        let detail = if response.status().as_u16() == 503 {
                            response_error_detail(&mut response)
                        } else {
                            None
                        };
                        Ok((response, detail))
                    },
                    &current,
                    // request_limit is emitted before the scan handler runs.
                    |(_, detail)| {
                        detail
                            .as_ref()
                            .and_then(|value| value["error"]["code"].as_str())
                            == Some("request_limit")
                    },
                )
            } else {
                send().map(|response| (response, None))
            }
        };
        if method != "GET" && !retry_idempotent && !retry_scan {
            crate::diagnostics::http(
                method,
                path,
                response
                    .as_ref()
                    .ok()
                    .map(|(response, _)| response.status().as_u16()),
                response.as_ref().err().map(|_| "transport_error"),
                started.elapsed(),
            );
        }
        let (mut response, detail) = response?;
        current()?;
        if !response.status().is_success() {
            let status = response.status().as_u16();
            let detail = if detail.is_some() || (retry_scan && status == 503) {
                detail
            } else {
                response_error_detail(&mut response)
            };
            current()?;
            crate::diagnostics::http(
                method,
                path,
                Some(status),
                detail
                    .as_ref()
                    .and_then(|value: &Value| value["error"]["code"].as_str()),
                started.elapsed(),
            );
            // Expiration and password changes can revoke the credential before logout.
            // Its native owner has already retired; an absent session needs no further deletion.
            if method == "DELETE" && path == "/api/auth/v1/session" && status == 401 {
                return Ok(Value::Null);
            }
            return Err(errors::request_failure(
                status,
                method,
                path,
                body.is_some_and(|v| v["create_only"] == true),
                detail.as_ref(),
            ));
        }
        let response_limit = if matches!(
            path,
            "/api/admin/v1/library-tools/documents" | "/api/me/v1/backup"
        ) {
            (2 * crate::library_documents::MAX_DOCUMENT + 1024) as u64
        } else if path == "/api/admin/v1/file-tags/pictures" {
            // An 8 MiB original is sent as hex plus its bounded identity envelope.
            JSON_LIMIT + 1024
        } else {
            JSON_LIMIT
        };
        let result = decode(&bytes(response, response_limit)?);
        current()?;
        result
    }
}

fn response_error_detail(response: &mut ureq::http::Response<ureq::Body>) -> Option<Value> {
    response
        .body_mut()
        .with_config()
        .limit(8192)
        .read_to_vec()
        .ok()
        .and_then(|bytes| serde_json::from_slice(&bytes).ok())
}

type HttpReply = ureq::http::Response<ureq::Body>;

/// One retry owner for access reads, adapted from @Szpieg0's Phémios PR #4.
/// Keep the last confirmed policy in force while this one request is pending.
/// A real denial, invalid policy or transport failure must reach the caller immediately.
fn access_response(
    send: impl Fn(Duration) -> Result<HttpReply, String>,
    current: impl Fn() -> Result<(), String>,
) -> Result<(HttpReply, Option<Value>), String> {
    let deadline = Instant::now() + Duration::from_secs(9);
    let mut delays = [1, 2, 4].as_slice();
    loop {
        current()?;
        let remaining = deadline
            .checked_duration_since(Instant::now())
            .filter(|time| !time.is_zero())
            .ok_or_else(|| failure(503))?;
        let mut reply = send(remaining)?;
        current()?;
        if !matches!(reply.status().as_u16(), 429 | 503) {
            return Ok((reply, None));
        }
        // A legacy server can send an explicitly empty 503. Give that response
        // one short recheck, never the extended wait for typed overload.
        let empty = reply.status().as_u16() == 503
            && reply
                .headers()
                .get("content-length")
                .is_some_and(|length| length == "0")
            && !reply.headers().contains_key("transfer-encoding");
        let detail = response_error_detail(&mut reply);
        let busy = matches!(
            detail
                .as_ref()
                .and_then(|value| value["error"]["code"].as_str()),
            Some("request_limit" | "authentication_busy" | "inspection_busy" | "personal_busy")
        );
        let delay = if delays.len() == 3 && empty {
            delays = &[];
            Some(Duration::from_millis(150))
        } else {
            delays
                .split_off_first()
                .copied()
                .filter(|_| busy)
                .map(Duration::from_secs)
        };
        let Some(delay) = delay.filter(|delay| Instant::now() + *delay < deadline) else {
            return Ok((reply, detail));
        };
        drop(reply);
        // Retiring a session should not tie up a native worker for four seconds.
        let wake = Instant::now() + delay;
        while let Some(left) = wake.checked_duration_since(Instant::now()) {
            current()?;
            std::thread::sleep(left.min(Duration::from_millis(100)));
        }
    }
}

/// Keep retry admission generic so artwork can retain its own transport diagnostics.
pub(super) fn read_response<E>(
    call: impl Fn() -> Result<ureq::http::Response<ureq::Body>, E>,
    current: impl Fn() -> Result<(), E>,
) -> Result<ureq::http::Response<ureq::Body>, E> {
    retry_when(call, current, |response| {
        matches!(response.status().as_u16(), 409 | 429 | 503)
    })
}

fn retry_when<T, E>(
    call: impl Fn() -> Result<T, E>,
    current: impl Fn() -> Result<(), E>,
    busy: impl Fn(&T) -> bool,
) -> Result<T, E> {
    let started = Instant::now();
    for attempt in 0..4 {
        current()?;
        let response = call();
        current()?;
        let response = response?;
        // A server-side queue may have already spent the entire short retry window.
        let delay = Duration::from_millis(150 << attempt);
        if !busy(&response) || started.elapsed() + delay > Duration::from_secs(3) {
            return Ok(response);
        }
        drop(response);
        std::thread::sleep(delay);
    }
    current()?;
    let response = call();
    current()?;
    response
}

#[cfg(test)]
#[path = "network_request_test_support.rs"]
mod test_support;
#[cfg(test)]
#[path = "network_request_tests.rs"]
mod tests;

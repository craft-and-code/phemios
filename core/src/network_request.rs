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
            read_response(
                || {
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
                },
                &current,
            )
            .map(|response| (response, None))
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
            let detail = if retry_scan && status == 503 {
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
    for attempt in 0..4 {
        current()?;
        let response = call();
        current()?;
        let response = response?;
        if !busy(&response) {
            return Ok(response);
        }
        drop(response);
        std::thread::sleep(Duration::from_millis(150 << attempt));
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

use crate::network::Client;
use std::net::{TcpStream, ToSocketAddrs};
use std::time::{Duration, Instant};
use tungstenite::{WebSocket, client::IntoClientRequest, stream::MaybeTlsStream};
pub(super) type Socket = WebSocket<MaybeTlsStream<TcpStream>>;
pub(super) fn connect(client: &Client) -> Result<Socket, String> {
    connect_admitted(client, || Ok(()))
}

/// Retry only an explicit capacity refusal before the WebSocket is upgraded.
/// No start request or audio is replayed; cancellation is checked during backoff.
/// The already-admitted first connection retains its ordinary Start/Stop exchange.
pub(super) fn connect_admitted(
    client: &Client,
    current: impl Fn() -> Result<(), String>,
) -> Result<Socket, String> {
    let deadline = Instant::now() + Duration::from_secs(8);
    let mut attempt = 0;
    loop {
        if attempt > 0 {
            current()?;
        }
        let mut retryable = false;
        let began = Instant::now();
        let result = connect_once(client, deadline, &mut retryable);
        if let Err(error) = &result {
            let code = match error.as_str() {
                "Impossible de joindre Aède." => Some("transport_error"),
                "La connexion sécurisée à Aède a échoué. Vérifiez le certificat du serveur." => {
                    Some("tls_failure")
                }
                _ => None,
            };
            if let Some(code) = code {
                crate::diagnostics::http(
                    "WS",
                    "/api/me/v1/playback",
                    None,
                    Some(code),
                    began.elapsed(),
                );
            }
        }
        if result.is_err() {
            current()?;
        }
        match result {
            Err(error) if retryable && attempt < 2 && Instant::now() < deadline => {
                let until = (Instant::now() + Duration::from_millis(150 << attempt)).min(deadline);
                while Instant::now() < until {
                    current()?;
                    std::thread::sleep(
                        Duration::from_millis(10)
                            .min(until.saturating_duration_since(Instant::now())),
                    );
                }
                if Instant::now() >= deadline {
                    return Err(error);
                }
                attempt += 1;
            }
            result => return result,
        }
    }
}

fn capacity_refusal(status: u16, body: Option<&[u8]>) -> bool {
    matches!(status, 429 | 503)
        && body
            .filter(|v| v.len() <= 8192)
            .and_then(|v| serde_json::from_slice::<serde_json::Value>(v).ok())
            .is_some_and(|v| {
                matches!(
                    v["error"]["code"].as_str(),
                    Some(
                        "authentication_busy"
                            | "playback_busy"
                            | "inspection_busy"
                            | "personal_busy"
                    )
                )
            })
}

fn connect_once(
    client: &Client,
    deadline: Instant,
    retryable: &mut bool,
) -> Result<Socket, String> {
    let began = Instant::now();
    let (server, token) = client.playback_credentials();
    let address = format!(
        "{}/api/me/v1/playback",
        server
            .replacen("https:", "wss:", 1)
            .replacen("http:", "ws:", 1)
    );
    let mut request = address
        .into_client_request()
        .map_err(|_| "Adresse de lecture invalide.")?;
    let host = request
        .uri()
        .host()
        .ok_or("Serveur audio invalide.")?
        .trim_matches(['[', ']']);
    let port = request
        .uri()
        .port_u16()
        .unwrap_or(if request.uri().scheme_str() == Some("wss") {
            443
        } else {
            80
        });
    let addresses = (host, port)
        .to_socket_addrs()
        .map_err(|_| "Impossible de joindre Aède.")?;
    let mut tcp = None;
    for address in addresses.take(8) {
        let remaining = deadline.saturating_duration_since(Instant::now());
        if remaining.is_zero() {
            break;
        }
        if let Ok(stream) =
            TcpStream::connect_timeout(&address, Duration::from_secs(3).min(remaining))
        {
            tcp = Some(stream);
            break;
        }
    }
    let tcp = tcp.ok_or("Impossible de joindre Aède.")?;
    let remaining = deadline.saturating_duration_since(Instant::now());
    if remaining.is_zero() {
        return Err("Flux audio refusé : vérifiez la session et le serveur Aède.".into());
    }
    tcp.set_read_timeout(Some(remaining))
        .map_err(|_| "Transport audio indisponible.")?;
    tcp.set_write_timeout(Some(Duration::from_secs(2)))
        .map_err(|_| "Transport audio indisponible.")?;
    request.headers_mut().insert(
        "Authorization",
        format!("Bearer {token}")
            .parse()
            .map_err(|_| "Session audio invalide.")?,
    );
    // Retain the pre-migration read budget instead of the new 128 KiB default.
    let config = tungstenite::protocol::WebSocketConfig::default()
        .read_buffer_size(4096)
        .write_buffer_size(0)
        .max_write_buffer_size(65536)
        .max_message_size(Some(32768))
        .max_frame_size(Some(32768));
    let (socket, _) = tungstenite::client_tls_with_config(
        request,
        tcp,
        Some(config),
        client.playback_connector(),
    )
    .map_err(|error| match error {
        tungstenite::HandshakeError::Failure(tungstenite::Error::Http(response)) => {
            let detail = response
                .body()
                .as_deref()
                .filter(|body| body.len() <= 8192)
                .and_then(|body| serde_json::from_slice::<serde_json::Value>(body).ok());
            crate::diagnostics::http(
                "WS",
                "/api/me/v1/playback",
                Some(response.status().as_u16()),
                detail
                    .as_ref()
                    .and_then(|value| value["error"]["code"].as_str()),
                began.elapsed(),
            );
            *retryable = capacity_refusal(response.status().as_u16(), response.body().as_deref());
            crate::network::playback_failure(response.status().as_u16(), response.body().as_deref())
        }
        tungstenite::HandshakeError::Failure(tungstenite::Error::Io(_)) => {
            "Impossible de joindre Aède.".to_owned()
        }
        tungstenite::HandshakeError::Failure(tungstenite::Error::Tls(_)) => {
            "La connexion sécurisée à Aède a échoué. Vérifiez le certificat du serveur.".to_owned()
        }
        _ => "Flux audio refusé : vérifiez la session et le serveur Aède.".to_owned(),
    })?;
    let tcp = match socket.get_ref() {
        MaybeTlsStream::Plain(tcp) => tcp,
        MaybeTlsStream::Rustls(tls) => &tls.sock,
        _ => return Err("Transport TLS audio indisponible.".into()),
    };
    tcp.set_read_timeout(Some(Duration::from_millis(20)))
        .map_err(|_| "Transport audio indisponible.")?;
    crate::diagnostics::http(
        "WS",
        "/api/me/v1/playback",
        Some(101),
        None,
        began.elapsed(),
    );
    Ok(socket)
}
pub(super) fn transient(error: &tungstenite::Error) -> bool {
    matches!(error,tungstenite::Error::Io(error) if matches!(error.kind(),std::io::ErrorKind::WouldBlock|std::io::ErrorKind::TimedOut))
}

#[cfg(test)]
#[path = "socket_tests.rs"]
mod tests;

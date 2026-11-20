use super::{LOOPBACK, PATH};
use crate::oauth_loopback;
use std::net::TcpStream;

fn callback(request: &[u8], expected_state: &str) -> Option<Result<String, String>> {
    let query = oauth_loopback::query(request, LOOPBACK, PATH)?;
    let (mut state, mut code, mut error) = (None, None, None);
    for (key, value) in url::form_urlencoded::parse(query.as_bytes()) {
        let slot = match key.as_ref() {
            "state" => &mut state,
            "code" => &mut code,
            "error" => &mut error,
            _ => continue,
        };
        if slot.replace(value).is_some() {
            return None;
        }
    }
    if state.as_deref() != Some(expected_state) {
        return None;
    }
    match (code, error.as_deref()) {
        (Some(code), None)
            if !code.is_empty()
                && code.len() <= 2048
                && code.bytes().all(|b| b.is_ascii_graphic()) =>
        {
            Some(Ok(code.into_owned()))
        }
        (None, Some(_)) => Some(Err("Autorisation TIDAL refusée ou annulée.".into())),
        _ => None,
    }
}

pub(super) fn read(stream: TcpStream, state: &str) -> Option<Result<String, String>> {
    oauth_loopback::read(stream, |head| callback(head, state))
}

#[cfg(test)]
#[path = "callback_tests.rs"]
mod tests;

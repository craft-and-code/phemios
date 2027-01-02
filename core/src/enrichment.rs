//! Private request preparation for shared app-owned service credentials.
use serde_json::{Value, json};
/// Attach only retained native keys after capability discovery; never accept keys from the WebView.
pub fn attach_service_keys(body: &mut Value, keys: &Value, status: &Value) -> Result<(), String> {
    let request = body
        .as_object_mut()
        .ok_or("Demande d’enrichissement invalide.")?;
    if request.contains_key("service_keys") || request.contains_key("discogs_token") {
        return Err("Les clés des sources externes restent dans la configuration native.".into());
    }
    let acoustid = request.get("identify") == Some(&Value::Bool(true))
        || request.get("operation").and_then(Value::as_str) == Some("analyze")
        // Only a contribution names its tracks by reference.
        || request.contains_key("references");
    let mut shared = json!({});
    for (stored, wire) in [("fanart", "fanarttv"), ("acoustid_user", "acoustid_user")] {
        if stored == "acoustid_user" && !acoustid {
            continue;
        }
        if let Some(value) = keys.get(stored) {
            let key = value.as_str().ok_or("Clés invalides.")?;
            if key.trim().is_empty() || key.len() > 1024 || key.chars().any(char::is_control) {
                return Err("Clé API invalide.".into());
            }
            shared[wire] = key.into();
        }
    }
    if shared.get("acoustid_user").is_some()
        && !status["capabilities"]
            .as_array()
            .is_some_and(|rows| rows.iter().any(|row| row == "acoustid_user_key_v1"))
    {
        return Err(
            "Mettez à jour puis redémarrez Aède pour utiliser la clé utilisateur AcoustID.".into(),
        );
    }
    if shared.as_object().is_some_and(|object| !object.is_empty()) {
        if !status["capabilities"]
            .as_array()
            .is_some_and(|rows| rows.iter().any(|row| row == "fetch_service_keys"))
        {
            return Err(
                "Mettez à jour puis redémarrez Aède pour utiliser les clés communes.".into(),
            );
        }
        request.insert("service_keys".into(), shared);
    }
    Ok(())
}
/// Native and server boundaries independently validate this provider credential.
pub fn validate_discogs_token(token: &str) -> Result<(), String> {
    if !(10..=128).contains(&token.len())
        || !token
            .bytes()
            .all(|byte| byte.is_ascii_alphanumeric() || b"-._".contains(&byte))
    {
        return Err("Jeton Discogs invalide.".into());
    }
    Ok(())
}
/// Attach the native token only to an explicit label-image fallback on a supporting engine.
pub fn attach_discogs_token(
    body: &mut Value,
    token: Option<&str>,
    status: &Value,
) -> Result<(), String> {
    let request = body.as_object_mut().ok_or("Demande de logo invalide.")?;
    if request.contains_key("discogs_token") {
        return Err("Le jeton Discogs reste dans la configuration native.".into());
    }
    let eligible = request
        .get("reference")
        .and_then(Value::as_str)
        .is_some_and(|reference| reference.starts_with("label:"))
        && request.get("discogs_fallback") == Some(&Value::Bool(true))
        && request.get("discogs_image") == Some(&Value::Bool(true))
        && request.get("bytes").is_none_or(Value::is_null);
    if !eligible {
        return Ok(());
    }
    let Some(token) = token else {
        return Ok(());
    };
    validate_discogs_token(token)?;
    if !status["capabilities"]
        .as_array()
        .is_some_and(|rows| rows.iter().any(|row| row == "label_logo_discogs_token_v1"))
    {
        return Err(
            "Mettez à jour puis redémarrez Aède pour utiliser le jeton Discogs de Phémios.".into(),
        );
    }
    request.insert("discogs_token".into(), token.into());
    Ok(())
}
#[cfg(test)]
#[path = "enrichment_tests.rs"]
mod tests;

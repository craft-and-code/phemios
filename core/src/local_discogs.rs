//! Device-local Discogs credential, separate from general enrichment keys.
use super::*;
impl Engine {
    /// Read only inside native, explicitly requested Discogs operations.
    pub fn discogs_token(&self) -> Result<Option<String>, String> {
        match self.config()?.get("discogs_token") {
            None | Some(Value::Null) => Ok(None),
            Some(Value::String(token)) => {
                crate::enrichment::validate_discogs_token(token)?;
                Ok(Some(token.clone()))
            }
            _ => Err("Jeton Discogs illisible.".into()),
        }
    }
    /// Empty input preserves the retained token; removal is explicit and keeps other keys.
    pub fn set_discogs_token(&self, token: &str, remove: bool) -> Result<(), String> {
        let mut value = self.config()?;
        if remove {
            value
                .as_object_mut()
                .ok_or("Configuration locale invalide.")?
                .remove("discogs_token");
        } else if !token.trim().is_empty() {
            let token = token.trim();
            crate::enrichment::validate_discogs_token(token)?;
            value["discogs_token"] = token.into();
        } else {
            return Ok(());
        }
        self.save(&value)
    }
}

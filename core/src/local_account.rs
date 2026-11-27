//! Explicit replacement of the bootstrap credentials, retaining the original personal owner.
use super::*;
impl Engine {
    /// Convert the existing local administrator under the captured authenticated engine session.
    /// The chosen password is never written to desktop configuration or returned to the WebView.
    pub fn initialize_account(
        &mut self,
        current: &crate::network::Client,
        username: &str,
        password: &str,
    ) -> Result<crate::network::Client, String> {
        crate::network::personal_account_name(username)?;
        let identity = current.account();
        if identity["account"]["role"] != "admin"
            || identity["server"].as_str() != self.address.as_deref()
        {
            return Err("Reconnectez le compte administrateur de ce moteur local.".into());
        }
        let status = current.request("GET", "/api/v1/status", &[], None)?;
        if !status["capabilities"]
            .as_array()
            .is_some_and(|rows| rows.iter().any(|value| value == "desktop_account_init_v1"))
        {
            return Err(
                "Mettez à jour puis redémarrez Aède pour initialiser votre compte administrateur."
                    .into(),
            );
        }
        let path = "/api/admin/v1/accounts/phemios-local";
        let account = current.request("GET", path, &[], None)?;
        if account["id"] != "local" || account["role"] != "admin" || account["enabled"] != true {
            return Err("Le compte administrateur de base a changé. Rechargez les comptes.".into());
        }
        if let Err(failure) = current.request(
            "PATCH",
            path,
            &[],
            Some(&json!({"expected_owner":"local","username":username,"password":password})),
        ) {
            // A lost acknowledgement may follow a committed password replacement.
            // Restart readiness will recover its authoritative interactive state.
            if current
                .request("GET", "/api/auth/v1/session", &[], None)
                .is_err()
            {
                self.stop_process();
            }
            return Err(failure);
        }
        let save = (|| {
            let mut value = self.config()?;
            value["interactive_login"] = true.into();
            value
                .as_object_mut()
                .ok_or("Configuration locale invalide.")?
                .remove("password");
            self.save(&value)
        })();
        if let Err(failure) = save {
            self.stop_process();
            return Err(format!(
                "{failure} Le compte est initialisé. Reconnectez-vous avec le mot de passe choisi."
            ));
        }
        self.login_account(username, password)
    }
}

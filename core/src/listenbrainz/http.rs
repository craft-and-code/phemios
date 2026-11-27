use serde_json::{Value, json};
use std::time::{Duration, Instant};
pub(super) struct Fault {
    pub(super) message: String,
    pub(super) retry: u64,
}
pub(super) struct Provider {
    pub(super) origin: String,
    next: Instant,
    agent: ureq::Agent,
}
impl Default for Provider {
    fn default() -> Self {
        Self {
            origin: "https://api.listenbrainz.org".into(),
            next: Instant::now(),
            agent: ureq::Agent::config_builder()
                .timeout_global(Some(Duration::from_secs(8)))
                .max_redirects(0)
                .http_status_as_error(false)
                .build()
                .into(),
        }
    }
}
impl Provider {
    pub(super) fn request(
        &mut self,
        token: &str,
        payload: Option<&Value>,
        current: &impl Fn() -> Result<(), String>,
    ) -> Result<Value, Fault> {
        let failure = |message: &str, retry| Fault {
            message: message.into(),
            retry,
        };
        current().map_err(|message| Fault { message, retry: 30 })?;
        if Instant::now() < self.next {
            return Err(failure(
                "ListenBrainz sera réessayé après son délai de requête.",
                1,
            ));
        }
        self.next = Instant::now() + Duration::from_secs(1);
        let user_agent = concat!(
            "Phemios/",
            env!("CARGO_PKG_VERSION"),
            " (https://github.com/craft-and-code/phemios)"
        );
        let response = if let Some(body) = payload {
            self.agent
                .post(format!("{}/1/submit-listens", self.origin))
                .header("Authorization", format!("Token {token}"))
                .header("User-Agent", user_agent)
                .header("Content-Type", "application/json")
                .send(body.to_string().as_bytes())
        } else {
            self.agent
                .get(format!("{}/1/validate-token", self.origin))
                .header("Authorization", format!("Token {token}"))
                .header("User-Agent", user_agent)
                .call()
        }
        .map_err(|_| {
            failure(
                "ListenBrainz est inaccessible. Les écoutes restent en attente.",
                30,
            )
        })?;
        current().map_err(|message| Fault { message, retry: 30 })?;
        let status = response.status().as_u16();
        let delay = response
            .headers()
            .get("X-RateLimit-Reset-In")
            .and_then(|h| h.to_str().ok())
            .and_then(|s| s.parse::<u64>().ok())
            .unwrap_or(60)
            .clamp(1, 86400);
        if status == 401 || status == 403 {
            return Err(failure(
                "ListenBrainz a refusé le jeton. Supprimez-le puis enregistrez un nouveau jeton.",
                86400,
            ));
        }
        if status == 429 {
            self.next = Instant::now() + Duration::from_secs(delay);
            return Err(failure(
                "Limite ListenBrainz atteinte. Les écoutes seront réessayées automatiquement.",
                delay,
            ));
        }
        if status != 200 {
            return Err(failure(
                "ListenBrainz n’a pas accepté les écoutes. La file d’attente est conservée.",
                if status >= 500 { 30 } else { 300 },
            ));
        }
        if response
            .headers()
            .get("X-RateLimit-Remaining")
            .is_some_and(|h| h == "0")
        {
            self.next = Instant::now() + Duration::from_secs(delay);
        }
        if payload.is_some() {
            return Ok(json!({"accepted":true}));
        }
        let mut response = response;
        let body = response
            .body_mut()
            .with_config()
            .limit(16384)
            .read_to_string()
            .map_err(|_| failure("Réponse ListenBrainz invalide.", 30))?;
        serde_json::from_str(&body).map_err(|_| failure("Réponse ListenBrainz invalide.", 30))
    }
}

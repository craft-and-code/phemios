//! One bounded entry per native window share, using the same protocol fields as the Cast sender.
use crate::presentation_server::DeliveryReport;
use aede_devices::CastLiveReport;
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use std::time::Duration;

#[derive(Serialize, Deserialize)]
struct Attempt {
    elapsed_ms: u64,
    started: bool,
    replace: bool,
    failed: bool,
    delivery: DeliveryReport,
    receiver: CastLiveReport,
}

impl Attempt {
    fn event(&self) -> Value {
        let mut event = json!(self);
        event["category"] = "chromecast".into();
        event
    }
}

pub(super) fn clean(event: &Value) -> Result<Value, String> {
    let mut data = event.clone();
    // Early development builds recorded the delivery counts before the sender exposed its typed report.
    if data.get("receiver").is_none()
        && let Some(failure) = data.get("failure").cloned()
    {
        data["failed"] = (!failure.is_null()).into();
        let mut receiver = json!({"stopUnconfirmed": data["stop_unconfirmed"] == true});
        if !failure.is_null() {
            receiver["playback"] = json!({"kind": failure, "reason": data["reason"],
                "detailedErrorCode": data["code"], "playerErrorCode": data["player_code"]});
            if serde_json::from_value::<CastLiveReport>(receiver.clone()).is_err() {
                receiver["playback"] = json!({"kind":"UNKNOWN"});
            }
        }
        data["receiver"] = receiver;
    }
    serde_json::from_value::<Attempt>(data)
        .map(|attempt| attempt.event())
        .map_err(|_| "Journal de diagnostic Chromecast invalide.".into())
}

pub(super) fn finished(
    elapsed: Duration,
    started: bool,
    replace: bool,
    failed: bool,
    delivery: &DeliveryReport,
    receiver: &CastLiveReport,
) -> Value {
    Attempt {
        elapsed_ms: u64::try_from(elapsed.as_millis()).unwrap_or(u64::MAX),
        started,
        replace,
        failed,
        delivery: *delivery,
        receiver: receiver.clone(),
    }
    .event()
}

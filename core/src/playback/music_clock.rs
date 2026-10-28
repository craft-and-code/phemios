//! Original PCM clock hint for ordinary music; explicit playback only.
use super::{Command, Policy};
use crate::network::Client;
use serde_json::Value;
use std::{
    cell::RefCell,
    sync::mpsc::{Receiver, TryRecvError},
};
pub(super) enum Prepared {
    Rate(Option<u32>),
    Control(Command),
}
fn rate_hint(detail: &Value, reference: &str) -> Result<Option<u32>, String> {
    if detail["reference"] != reference {
        return Err("Propriétés audio Aède incohérentes.".into());
    }
    let rate = &detail["properties"]["sample_rate"];
    if rate.is_null() {
        return Ok(None);
    }
    let rate = rate.as_u64().ok_or("Fréquence audio Aède invalide.")?;
    // Original DSD clocks and PCM beyond this device profile retain the
    // existing listening conversion; this hint never admits DoP hardware.
    Ok(u32::try_from(rate)
        .ok()
        .filter(|rate| (8000..=192000).contains(rate)))
}
pub(super) fn prepare(
    client: &Client,
    reference: &str,
    policy: Policy,
    commands: &Receiver<Command>,
) -> Result<Prepared, String> {
    let pending = RefCell::new(None);
    let current = || {
        if pending.borrow().is_some() {
            return Err("Préparation audio annulée.".into());
        }
        match commands.try_recv() {
            Ok(command) => *pending.borrow_mut() = Some(command),
            Err(TryRecvError::Disconnected) => *pending.borrow_mut() = Some(Command::Stop),
            Err(TryRecvError::Empty) => {}
        }
        if pending.borrow().is_some() {
            Err("Préparation audio annulée.".into())
        } else {
            Ok(())
        }
    };
    let result = (|| {
        current()?;
        if policy != Policy::WithoutEffects {
            return Ok(None);
        }
        let detail = client.request_admitted(
            "GET",
            "/api/v1/track",
            &[("ref", reference)],
            None,
            current,
        )?;
        rate_hint(&detail, reference)
    })();
    if let Some(command) = pending.into_inner() {
        Ok(Prepared::Control(command))
    } else {
        result.map(Prepared::Rate)
    }
}
#[cfg(test)]
#[path = "music_clock_tests.rs"]
mod tests;

//! Bind private streaming operations to the exact native Aède account and its current policy.
use crate::aede::Aede;
use phemios_core::{federation::Source, network::Client, tidal_auth::keychain_account};
use serde::Deserialize;
use std::sync::{Arc, Mutex, atomic::AtomicU64};

#[derive(Deserialize)]
pub(crate) struct Account {
    source: String,
    session: String,
}

pub(crate) struct Owner {
    unavailable: &'static str,
    pub(crate) source: Source,
    client: Client,
    session: Arc<Mutex<Option<Client>>>,
    generation: Arc<AtomicU64>,
    pub(crate) ticket: String,
    pub(crate) key: String,
}

impl Owner {
    pub(crate) fn capture(
        state: &Aede,
        account: Account,
        unavailable: &'static str,
    ) -> Result<Self, String> {
        let source = crate::aede::source(Some(&account.source))?;
        let held = state.owner(source);
        let client = crate::aede::client(held)?;
        if !matches!(
            client.account()["account"]["role"].as_str(),
            Some("user" | "admin")
        ) {
            return Err(unavailable.into());
        }
        let key = keychain_account(source, &client)?;
        let owner = Self {
            unavailable,
            source,
            client,
            session: held.session.clone(),
            generation: held.generation.clone(),
            ticket: account.session,
            key,
        };
        owner.current(|| Ok(()))?;
        Ok(owner)
    }

    pub(crate) fn current<T>(&self, work: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
        crate::sessions::with_current(
            &self.session,
            &self.generation,
            &self.ticket,
            &self.client,
            work,
        )
    }

    pub(crate) fn admit(&self) -> Result<(), String> {
        if self
            .client
            .external_parental_status_admitted(|| self.current(|| Ok(())))?
            .is_some_and(|status| status["policy"]["enabled"] == true)
        {
            return Err(self.unavailable.into());
        }
        self.current(|| Ok(()))
    }
}

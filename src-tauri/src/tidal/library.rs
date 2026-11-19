//! Aède account admission and the macOS Keychain boundary for a private TIDAL collection.
use crate::aede::{Aede, blocking, bridge};
use phemios_core::{
    network::Client,
    tidal_auth::{AlbumPage, CatalogueQuery, CollectionSession, keychain_account},
};
use security_framework::passwords::{
    delete_generic_password, get_generic_password, set_generic_password,
};
use serde::Deserialize;
use std::sync::{
    Arc, Mutex,
    atomic::{AtomicU64, Ordering},
};
use tauri::{State, Window, ipc::Channel};

const SERVICE: &str = "fr.craftandcode.phemios.streaming.tidal";
const ITEM_NOT_FOUND: i32 = -25300; // errSecItemNotFound
const BUSY: &str = "La connexion TIDAL est occupée. Réessayez.";
const KEYCHAIN_READ: &str = "Impossible de lire la session TIDAL dans le Trousseau macOS.";
const KEYCHAIN_WRITE: &str = "Impossible d’enregistrer la session TIDAL dans le Trousseau macOS.";
const KEYCHAIN_DELETE: &str = "Impossible de supprimer la session TIDAL du Trousseau macOS.";
const RECONNECT: &str = "La session TIDAL a expiré. Reconnectez votre compte.";

#[derive(Default)]
pub(crate) struct Credentials(Arc<StoreGate>);

#[derive(Default)]
struct StoreGate {
    operation: Mutex<()>,
    revision: AtomicU64,
}

#[derive(Deserialize)]
pub(crate) struct Account {
    source: String,
    session: String,
}

struct Owner {
    client: Client,
    session: Arc<Mutex<Option<Client>>>,
    generation: Arc<AtomicU64>,
    ticket: String,
    key: String,
}

impl Owner {
    fn capture(state: &Aede, account: Account) -> Result<Self, String> {
        let source = crate::aede::source(Some(&account.source))?;
        let held = state.owner(source);
        let client = crate::aede::client(held)?;
        if !matches!(
            client.account()["account"]["role"].as_str(),
            Some("user" | "admin")
        ) {
            return Err("TIDAL est indisponible pour ce compte Phémios.".into());
        }
        let key = keychain_account(source, &client)?;
        let owner = Self {
            client,
            session: held.session.clone(),
            generation: held.generation.clone(),
            ticket: account.session,
            key,
        };
        owner.current(|| Ok(()))?;
        Ok(owner)
    }

    fn current<T>(&self, work: impl FnOnce() -> Result<T, String>) -> Result<T, String> {
        crate::sessions::with_current(
            &self.session,
            &self.generation,
            &self.ticket,
            &self.client,
            work,
        )
    }

    fn admit(&self) -> Result<(), String> {
        if self
            .client
            .external_parental_status_admitted(|| self.current(|| Ok(())))?
            .is_some_and(|status| status["policy"]["enabled"] == true)
        {
            return Err("TIDAL est indisponible pour ce compte Phémios.".into());
        }
        self.current(|| Ok(()))
    }

    fn load(&self) -> Result<Option<CollectionSession>, String> {
        self.current(|| Ok(()))?;
        let result = match get_generic_password(SERVICE, &self.key) {
            Ok(bytes) => CollectionSession::open(&bytes).map(Some),
            Err(error) if error.code() == ITEM_NOT_FOUND => Ok(None),
            Err(_) => Err(KEYCHAIN_READ.into()),
        };
        self.current(|| result)
    }

    fn save(&self, credentials: &CollectionSession) -> Result<(), String> {
        set_generic_password(SERVICE, &self.key, &credentials.private_bytes()?)
            .map_err(|_| KEYCHAIN_WRITE.into())
    }

    fn delete(&self) -> Result<(), String> {
        self.current(|| Ok(()))?;
        match delete_generic_password(SERVICE, &self.key) {
            Ok(()) => Ok(()),
            Err(error) if error.code() == ITEM_NOT_FOUND => Ok(()),
            Err(_) => Err(KEYCHAIN_DELETE.into()),
        }
    }

    fn refresh(&self, credentials: &mut CollectionSession, force: bool) -> Result<bool, String> {
        self.current(|| Ok(()))?;
        // A returned refresh token may already replace its predecessor at TIDAL.
        // Commit it to the captured slot while holding the credential gate.
        let refreshed = credentials.refresh(force)?;
        if refreshed {
            self.save(credentials)?;
        }
        self.current(|| Ok(refreshed))
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct ConnectRequest {
    request_id: u32,
    client_id: String,
    account: Account,
}

#[tauri::command]
pub(crate) fn tidal_connect_start(
    version: u32,
    request: ConnectRequest,
    result: Channel<Option<String>>,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
    pending: State<'_, super::ConnectionTest>,
) -> Result<(), String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, request.account)?;
    let gate = credentials.0.clone();
    let revision = gate.revision.load(Ordering::Acquire);
    super::launch(
        &pending,
        request.request_id,
        request.client_id,
        result,
        move |test, cancelled| {
            owner.admit()?;
            let retired = || cancelled() || owner.current(|| Ok(())).is_err();
            let session = test.run_collection(retired)?;
            let _gate = gate.operation.lock().map_err(|_| BUSY)?;
            owner.admit()?;
            if retired() || gate.revision.load(Ordering::Acquire) != revision {
                return Err("Test de connexion TIDAL annulé.".into());
            }
            owner.current(|| owner.save(&session))
        },
    )
}

#[tauri::command]
pub(crate) async fn tidal_albums(
    version: u32,
    account: Account,
    cursor: Option<String>,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<Option<AlbumPage>, String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, account)?;
    let gate = credentials.0.clone();
    read_catalogue(owner, gate, CatalogueQuery::Albums, cursor).await
}

#[derive(Deserialize)]
pub(crate) struct CatalogueRequest {
    account: Account,
    query: CatalogueQuery,
    cursor: Option<String>,
}

#[tauri::command]
pub(crate) async fn tidal_catalogue(
    version: u32,
    request: CatalogueRequest,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<Option<AlbumPage>, String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, request.account)?;
    read_catalogue(owner, credentials.0.clone(), request.query, request.cursor).await
}

async fn read_catalogue(
    owner: Owner,
    gate: Arc<StoreGate>,
    query: CatalogueQuery,
    cursor: Option<String>,
) -> Result<Option<AlbumPage>, String> {
    blocking(move || {
        let _gate = gate.operation.lock().map_err(|_| BUSY)?;
        let Some(mut session) = owner.load()? else {
            return Ok(None);
        };
        owner.admit()?;
        let refreshed = owner.refresh(&mut session, false)?;
        let first = session.catalogue(&query, cursor.as_deref())?;
        let page = if let Some(page) = first {
            page
        } else if refreshed {
            return Err(RECONNECT.into());
        } else {
            owner.refresh(&mut session, true)?;
            session
                .catalogue(&query, cursor.as_deref())?
                .ok_or(RECONNECT)?
        };
        owner.current(|| Ok(Some(page)))
    })
    .await
}

#[tauri::command]
pub(crate) async fn tidal_status(
    version: u32,
    account: Account,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<bool, String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, account)?;
    let gate = credentials.0.clone();
    blocking(move || {
        let _gate = gate.operation.lock().map_err(|_| BUSY)?;
        let connected = owner.load()?.is_some();
        if connected {
            owner.admit()?;
        }
        owner.current(|| Ok(connected))
    })
    .await
}

#[tauri::command]
pub(crate) async fn tidal_disconnect(
    version: u32,
    account: Account,
    window: Window,
    aede: State<'_, Aede>,
    credentials: State<'_, Credentials>,
) -> Result<(), String> {
    bridge(version)?;
    super::check_window(&window)?;
    let owner = Owner::capture(&aede, account)?;
    let gate = credentials.0.clone();
    blocking(move || {
        let _gate = gate.operation.lock().map_err(|_| BUSY)?;
        owner.delete()?;
        gate.revision.fetch_add(1, Ordering::Release);
        Ok(())
    })
    .await
}

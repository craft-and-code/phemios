//! A retained, owner-bound transfer job; only discovered native destinations are admitted.
use crate::aede::{Aede, blocking, bridge, client};
use phemios_core::{
    federation::{self, Source},
    network::Client,
};
use phemios_transfer::{Mounted, MtpTarget};
use serde_json::{Value, json};
use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicBool, AtomicU64, Ordering},
    },
};
use tauri::{AppHandle, Manager, State};
#[path = "transfer_companions.rs"]
mod companions;
#[path = "transfer_job.rs"]
mod job;
#[path = "transfer_plan.rs"]
mod plan;
#[path = "transfer_roots.rs"]
mod roots;
#[path = "transfer_selection.rs"]
mod selection;
#[derive(Clone)]
pub(crate) enum Target {
    Mounted(Mounted),
    Mtp(MtpTarget),
}
#[derive(Clone)]
pub(crate) struct Owner {
    client: Client,
    session: Arc<Mutex<Option<Client>>>,
    generation: Arc<AtomicU64>,
    ticket: String,
}
impl Owner {
    fn confirm(&self) -> Result<(), String> {
        crate::sessions::with_current(
            &self.session,
            &self.generation,
            &self.ticket,
            &self.client,
            || Ok(()),
        )
    }
}
#[derive(Clone)]
pub(crate) struct Item {
    owner: Owner,
    reference: String,
    stamp: String,
    relative: PathBuf,
    bytes: u64,
    companions: Vec<companions::Companion>,
}
pub(crate) struct Preview {
    id: String,
    target: Target,
    additional: Vec<(Target, Option<roots::Protection>)>,
    protection: Option<roots::Protection>,
    items: Vec<Item>,
    options: Value,
    bytes: u64,
}
impl Preview {
    fn destinations(&self) -> impl Iterator<Item = (&Target, Option<&roots::Protection>)> {
        std::iter::once((&self.target, self.protection.as_ref())).chain(
            self.additional
                .iter()
                .map(|(target, protection)| (target, protection.as_ref())),
        )
    }

    fn confirm_destination(&self) -> Result<(), String> {
        self.destinations().try_for_each(confirm_target)
    }
}
fn confirm_target(
    (target, protection): (&Target, Option<&roots::Protection>),
) -> Result<(), String> {
    match target {
        Target::Mounted(_) => protection
            .ok_or("Protection du transfert absente. Recréez l’aperçu.")?
            .confirm(),
        Target::Mtp(_) => Ok(()),
    }
}
fn validate_destinations(targets: &[Target]) -> Result<(), String> {
    if targets.len() > 1 {
        let mut paths: Vec<PathBuf> = Vec::new();
        for target in targets {
            let Target::Mounted(mount) = target else {
                return Err(
                    "Le transfert multiple nécessite des dossiers ou volumes montés.".into(),
                );
            };
            if mount.apple_ipod() {
                return Err("L’iPod doit être transféré séparément.".into());
            }
            mount.confirm()?;
            let canonical = mount
                .path()
                .canonicalize()
                .map_err(|_| "Destination indisponible.")?;
            if paths
                .iter()
                .any(|path| path.starts_with(&canonical) || canonical.starts_with(path))
            {
                return Err(
                    "Les destinations ne doivent pas se contenir ou désigner le même dossier."
                        .into(),
                );
            }
            paths.push(canonical);
        }
    }
    Ok(())
}
#[derive(Default)]
pub(crate) struct Transfers {
    pub(crate) targets: Mutex<Vec<(String, Target)>>,
    pub(crate) volumes: Mutex<Vec<(String, phemios_core::volumes::Volume)>>,
    pub(crate) folder: Mutex<Vec<Mounted>>,
    pub(crate) discovery: Mutex<()>,
    pub(crate) inventory: Mutex<Value>,
    preview: Mutex<Option<Preview>>,
    pub(crate) running: AtomicBool,
    cancel: AtomicBool,
    status: Mutex<Value>,
    owners: Mutex<Vec<Owner>>,
    pub(crate) serial: AtomicU64,
}
impl Transfers {
    /// Serialize discovery, preview, start and ejection; running work owns every destination.
    pub(crate) fn idle_destinations(&self) -> Result<std::sync::MutexGuard<'_, ()>, String> {
        let lease = self
            .discovery
            .try_lock()
            .map_err(|_| "Lecteurs occupés. Attendez la fin de l’action en cours.")?;
        if self.running.load(Ordering::Acquire) {
            return Err(
                "Attendez la fin du transfert avant d’éjecter ou modifier les lecteurs.".into(),
            );
        }
        Ok(lease)
    }
    pub(crate) fn retire_preview(&self) -> Result<(), String> {
        *self.preview.lock().map_err(|_| "Aperçu occupé.")? = None;
        Ok(())
    }
    fn take_preview(&self, id: &str) -> Result<Preview, String> {
        self.preview
            .lock()
            .map_err(|_| "Aperçu occupé.")?
            .take_if(|preview| preview.id == id)
            .ok_or_else(|| "Recréez l’aperçu avant le transfert.".into())
    }
    fn status(&self) -> Result<Value, String> {
        if self
            .owners
            .lock()
            .map_err(|_| "Transfert occupé.")?
            .iter()
            .any(|o| o.confirm().is_err())
        {
            self.cancel.store(true, Ordering::Release);
            return Ok(json!({"phase":"idle","running":self.running.load(Ordering::Acquire)}));
        }
        let mut status = self.status.lock().map_err(|_| "Transfert occupé.")?.clone();
        if !status.is_object() {
            status = json!({"phase":"idle"});
        }
        status["running"] = self.running.load(Ordering::Acquire).into();
        Ok(status)
    }
    fn update(&self, value: Value) {
        if let Ok(mut status) = self.status.lock() {
            *status = value;
        }
    }
}
#[tauri::command]
pub(crate) async fn transfer_prepare(
    version: u32,
    destination: String,
    destinations: Option<Vec<String>>,
    references: Vec<String>,
    options: Value,
    expected_sessions: Value,
    state: State<'_, Aede>,
    transfer: State<'_, Arc<Transfers>>,
) -> Result<Value, String> {
    bridge(version)?;
    if references.is_empty() || references.len() > 4096 || transfer.running.load(Ordering::Acquire)
    {
        return Err("Sélection vide, trop grande ou transfert en cours.".into());
    }
    job::options(&options)?;
    if let Some(row) = transfer
        .inventory
        .lock()
        .map_err(|_| "Lecteurs indisponibles.")?["volumes"]
        .as_array()
        .and_then(|rows| rows.iter().find(|row| row["id"] == destination))
        && row["available"] == false
    {
        return Err(row["unavailableReason"]
            .as_str()
            .unwrap_or("Ce lecteur n’est pas compatible avec le transfert.")
            .into());
    }
    let destinations = destinations.unwrap_or_else(|| vec![destination.clone()]);
    if destinations.is_empty()
        || destinations.len() > 8
        || destinations.first() != Some(&destination)
        || destinations
            .iter()
            .collect::<std::collections::BTreeSet<_>>()
            .len()
            != destinations.len()
    {
        return Err("Sélection de destinations invalide (maximum 8).".into());
    }
    let mut selected = Vec::new();
    let mut seen = std::collections::BTreeSet::new();
    for reference in references {
        if reference.len() > 4096 || !reference.starts_with("track:") {
            return Err("Sélection audio invalide.".into());
        }
        if !seen.insert(reference.clone()) {
            continue;
        }
        let (source, raw) = federation::resolve(&reference)?;
        let owner = state.owner(source);
        let expected = expected_sessions[source.name()]
            .as_str()
            .ok_or("Session de transfert indisponible.")?
            .to_owned();
        let owner = Owner {
            client: client(owner)?,
            session: owner.session.clone(),
            generation: owner.generation.clone(),
            ticket: expected,
        };
        owner.confirm()?;
        selected.push((source, raw, owner));
    }
    let engine = state.engine.clone();
    let transfer = transfer.inner().clone();
    blocking(move || {
        let _destinations = transfer.idle_destinations()?;
        let mut resolved = Vec::new();
        {
            let inventory = transfer
                .inventory
                .lock()
                .map_err(|_| "Lecteurs indisponibles.")?;
            let targets = transfer
                .targets
                .lock()
                .map_err(|_| "Lecteurs indisponibles.")?;
            for id in &destinations {
                if inventory["volumes"]
                    .as_array()
                    .and_then(|rows| rows.iter().find(|row| row["id"] == *id))
                    .is_some_and(|row| row["available"] == false)
                {
                    return Err("Destination indisponible.".into());
                }
                resolved.push(
                    targets
                        .iter()
                        .find(|(key, _)| key == id)
                        .map(|(_, target)| target.clone())
                        .ok_or("Actualisez puis sélectionnez le lecteur.")?,
                );
            }
        }
        validate_destinations(&resolved)?;
    let target = resolved.remove(0);

        if let Target::Mounted(mount) = &target {
            mount.confirm()?;
            if mount.apple_ipod() && !phemios_transfer::podkit_available() { return Err("Installez podkit pour transférer vers un iPod Apple compatible.".into()); }
        }
        if matches!(&target,Target::Mtp(_)) && options["replace"] == true { return Err("Le remplacement de fichiers MTP existants n’est pas disponible.".into()); }
        if matches!(&target,Target::Mounted(m) if m.apple_ipod()) && (options["format"] != "original" || options["verify"] != false || options["replace"] != false || options["includeExtras"] == true) { return Err("Utilisez le profil automatique iPod sans remplacement ni vérification octet par octet.".into()); }
        let mut local_roots = std::collections::BTreeSet::new();
        let mut remote_roots = std::collections::BTreeSet::new();
        let mut items = Vec::new(); let mut bytes = 0u64; let mut paths = std::collections::BTreeSet::new();
        let mut output_paths = std::collections::BTreeSet::new(); let mut display_paths = Vec::new();
        let converted = options["format"] != "original";
        let mut companion_ids = std::collections::BTreeSet::new();
        for source in [Source::Local, Source::Server] {
            let rows: Vec<_> = selected.iter().filter(|(s,_,_)| *s == source).collect();
            let mut scanned_at = None;
            let mut offset=0;
            while offset<rows.len() {
                let mut end=offset; let mut budget=32;
                while end<rows.len().min(offset+200) {
                    let size=serde_json::to_string(&rows[end].1).map_err(|_|"Référence de transfert invalide.")?.len()+1;
                    if budget+size>14*1024 {break;}
                    budget+=size;end+=1;
                }
                if end==offset {return Err("Référence de transfert trop grande.".into());}
                let batch=&rows[offset..end];offset=end;
                let owner = &batch[0].2;
                owner.confirm()?;
                owner.client.require_unrestricted_download_admitted(|| owner.confirm())?;
                if scanned_at.is_none() {
                    let status = owner.client.request_admitted("GET", "/api/v1/status", &[], None, || owner.confirm())?;
                    if !status["capabilities"].as_array().is_some_and(|v| v.iter().any(|v| v == "original_exports")) { return Err("Mettez à jour puis redémarrez Aède pour transférer les originaux audio.".into()); }
                    if !status["capabilities"].as_array().is_some_and(|v| v.iter().any(|v| v == "export_track_visibility")) { return Err("Mettez à jour puis redémarrez Aède pour respecter les pistes décochées lors des copies.".into()); }
                    if options["includeExtras"] == true && !status["capabilities"].as_array().is_some_and(|v| v.iter().any(|v| v == "export_companions_v1")) { return Err("Mettez à jour puis redémarrez Aède pour copier les fichiers associés.".into()); }
                    if converted && !status["capabilities"].as_array().is_some_and(|v| v.iter().any(|v| v == "export_conversion_plans")) { return Err("Mettez à jour puis redémarrez Aède pour afficher les noms après conversion.".into()); }
                }
                let references: Vec<_> = batch.iter().map(|(_,r,_)| r.as_str()).collect();
                let mut payload = json!({"references":references,"omit_hidden":options["includeExcluded"] != true});
                if options["includeExtras"] == true { payload["extras"] = "all".into(); }
                if converted { payload["format"] = options["format"].clone(); }
                let value = owner.client.request_admitted("POST", "/api/me/v1/exports/plan", &[], Some(&payload), || owner.confirm())?;
                owner.confirm()?;
                let stamp = value["scanned_at"].as_u64().ok_or("Plan de copie invalide ; mettez à jour Aède.")?;
                if scanned_at.is_some_and(|previous| previous != stamp) { return Err("Le catalogue a changé ; recommencez l’aperçu.".into()); }
                scanned_at = Some(stamp);
                let roots: Vec<String> = value["roots"].as_array().filter(|v| v.len() <= 4096).ok_or("Racines de copie invalides.")?.iter().map(|v| v.as_str().filter(|s| s.len() <= 4096 && !s.contains('\0')).map(str::to_owned).ok_or("Racine de copie invalide.")).collect::<Result<_,_>>()?;
                match source {
                    Source::Local => local_roots.extend(roots),
                    Source::Server => remote_roots.extend(roots),
                }
                if local_roots.len() > 4096 || remote_roots.len() > 4096 {
                    return Err("Trop de racines de transfert.".into());
                }
                let indices = selection::selected_rows(&value, &references, options["includeExcluded"] == true)?;
                let returned = value["items"].as_array().ok_or("Plan de copie incomplet.")?;
                let batch_start = items.len();
                for (row, index) in returned.iter().zip(indices) {
                    let expected = batch[index];
                    if row["reference"] != expected.1 { return Err("Identité de copie invalide.".into()); }
                    let parts: Vec<String> = row["components"].as_array().ok_or("Chemin de copie absent.")?.iter().map(|v| v.as_str().map(str::to_owned).ok_or("Chemin de copie invalide.")).collect::<Result<_,_>>()?;
                    let mut relative = phemios_transfer::relative(&parts)?;
                    let (mut output, mut output_key) = plan::output(row, &parts, converted)?;
                    if selected.iter().any(|(s,_,_)| *s != source) { output = PathBuf::from(source.name()).join(output); output_key.insert(0,source.name().into()); }
                    plan::admit(&mut output_paths, output_key)?;
                    display_paths.push(output);
                    // Both libraries may contain identically named releases; keep the origins separate.
                    if selected.iter().any(|(s,_,_)| *s != source) { relative = PathBuf::from(source.name()).join(relative); }
                    let mut key:Vec<String>=row["key"].as_array().filter(|v| v.len()==parts.len()).ok_or("Clé de copie invalide.")?.iter().map(|v|v.as_str().filter(|v|v.len()<=1024).map(str::to_owned).ok_or("Clé de copie invalide.")).collect::<Result<_,_>>()?;
                    if selected.iter().any(|(s,_,_)|*s!=source){key.insert(0,source.name().into());}
                    if !paths.insert(key) { return Err("Plusieurs pistes partagent le même chemin de destination. Réduisez la sélection.".into()); }
                    let size = row["bytes"].as_u64().filter(|v| *v > 0 && *v <= 64 * 1024 * 1024 * 1024).ok_or("Taille de copie invalide.")?;
                    bytes = bytes.checked_add(size).ok_or("Sélection trop volumineuse.")?;
                    items.push(Item { owner: owner.clone(), reference: expected.1.clone(), stamp: row["stamp"].as_str().filter(|v| v.len() <= 128).ok_or("Version de fichier absente.")?.to_owned(), relative, bytes:size, companions: Vec::new() });
                }
                if options["includeExtras"] == true {
                    let prefix = selected.iter().any(|(s,_,_)| *s != source).then_some(source.name());
                    companions::attach(&value, &mut items[batch_start..], source.name(), prefix, &mut companion_ids, &mut output_paths, &mut bytes)?;
                    display_paths.extend(items[batch_start..].iter().flat_map(|item| item.companions.iter().map(|file| file.relative.clone())));
                }
            }
        }
        if items.is_empty() { return Err("Toutes les pistes sélectionnées sont décochées ; aucun fichier à copier.".into()); }
        let omitted = selected.len().saturating_sub(items.len());
        let local_roots = local_roots.into_iter().collect::<Vec<_>>();
        let remote_roots = remote_roots.into_iter().collect::<Vec<_>>();
        let protect = |target: &Target| match target {
            Target::Mounted(mount) => roots::Protection::capture(mount, engine.clone(), &local_roots, &remote_roots).map(Some),
            Target::Mtp(_) => Ok(None),
        };
        let protection = protect(&target)?;
        let additional = resolved.into_iter().map(|target| { let protection = protect(&target)?; Ok((target, protection)) }).collect::<Result<Vec<_>, String>>()?;
        let id = transfer.serial.fetch_add(1, Ordering::Relaxed).to_string();
        let result = json!({"id":id,"tracks":items.len(),"omitted":omitted,"bytes":bytes,"destination":destination,"destinations":destinations,"ipod":matches!(&target, Target::Mounted(m) if m.apple_ipod()),"files":display_paths.iter().take(30).map(|path| path.to_string_lossy()).collect::<Vec<_>>()});
        *transfer.preview.lock().map_err(|_| "Aperçu occupé.")? = Some(Preview { id, target, additional, protection, items, options, bytes });
        Ok(result)
    }).await
}
#[tauri::command]
pub(crate) async fn transfer_start(
    version: u32,
    id: String,
    app: AppHandle,
    state: State<'_, Aede>,
    transfer: State<'_, Arc<Transfers>>,
) -> Result<Value, String> {
    bridge(version)?;
    let _discovery = transfer.idle_destinations()?;
    let preview = transfer.take_preview(&id)?;
    preview.confirm_destination()?;
    for item in &preview.items {
        item.owner.confirm()?;
    }
    let executable = state
        .engine
        .lock()
        .map_err(|_| "Moteur occupé.")?
        .copy_executable();
    let root = app
        .path()
        .app_cache_dir()
        .map_err(|_| "Cache de transfert indisponible.")?
        .join("transfers");
    let mut owners = transfer.owners.lock().map_err(|_| "Transfert occupé.")?;
    if transfer
        .running
        .compare_exchange(false, true, Ordering::AcqRel, Ordering::Acquire)
        .is_err()
    {
        return Err("Un transfert est déjà en cours.".into());
    }
    owners.clear();
    for item in &preview.items {
        if !owners
            .iter()
            .any(|o| o.client.same_session(&item.owner.client))
        {
            owners.push(item.owner.clone());
        }
    }
    drop(owners);
    transfer.cancel.store(false, Ordering::Release);
    transfer.update(
        json!({"phase":"preparing","done":0,"total":preview.items.len() * (1 + preview.additional.len()),"bytes":preview.bytes}),
    );
    let transfer = transfer.inner().clone();
    std::thread::spawn(move || job::run(transfer, preview, executable, root));
    Ok(json!({"started":true}))
}
#[tauri::command]
pub(crate) fn transfer_status(
    version: u32,
    transfer: State<'_, Arc<Transfers>>,
) -> Result<Value, String> {
    bridge(version)?;
    transfer.status()
}
#[tauri::command]
pub(crate) fn transfer_cancel(
    version: u32,
    transfer: State<'_, Arc<Transfers>>,
) -> Result<(), String> {
    bridge(version)?;
    transfer.cancel.store(true, Ordering::Release);
    Ok(())
}

#[cfg(test)]
#[path = "transfer_tests.rs"]
mod tests;

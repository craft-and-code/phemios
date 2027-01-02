//! Translate bounded, known error codes without echoing server-controlled text.
use super::{Value, failure};

const NO_ARTWORK_FOLDER: &str = "Aucun emplacement pour ce visuel : les albums de cet artiste n’ont pas de dossier commun et son ID MusicBrainz est absent.";

pub(super) fn busy_failure(status: u16, code: Option<&str>) -> Option<&'static str> {
    if !matches!(status, 429 | 503) {
        return None;
    }
    match code {
        Some("accounts_unavailable") => Some(
            "Aède ne peut pas lire ses comptes. Vérifiez les permissions et les journaux du serveur.",
        ),
        Some("authentication_busy") => Some(
            "Aède est temporairement occupé à vérifier les connexions. Réessayez dans quelques instants.",
        ),
        Some("inspection_busy" | "personal_busy") => {
            Some("Aède prépare d’autres demandes. Patientez un instant puis réessayez.")
        }
        Some("playback_busy") => Some(
            "Toutes les connexions de lecture d’Aède sont utilisées. Arrêtez une autre lecture ou réessayez dans quelques instants.",
        ),
        Some("session_limit") => {
            Some("La limite de sessions Aède est atteinte. Déconnectez une session inutilisée.")
        }
        Some("login_limited") => {
            Some("Trop de tentatives de connexion à Aède. Patientez une minute avant de réessayer.")
        }
        _ => None,
    }
}

pub(super) fn request_failure(
    status: u16,
    method: &str,
    path: &str,
    create_only: bool,
    detail: Option<&Value>,
) -> String {
    let code = detail.and_then(|v| v["error"]["code"].as_str());
    if path.starts_with("/api/me/v1/physical-") {
        let message = match (status, code) {
            (409, Some("physical_invalid")) => Some(
                "Cet exemplaire a changé. Fermez puis rechargez sa fiche avant de réessayer ; votre saisie reste affichée.",
            ),
            (_, Some("physical_not_found")) => Some(
                "Cet exemplaire ou sa photo n’est plus disponible. Actualisez votre collection.",
            ),
            (_, Some("physical_unavailable")) => {
                Some("La collection physique n’est pas disponible pour un compte supervisé.")
            }
            (_, Some("physical_provider_unavailable")) => Some(
                "Ce moteur ne propose pas ce fournisseur. La saisie manuelle reste disponible.",
            ),
            (_, Some("physical_provider_busy")) => Some(
                "MusicBrainz est temporairement occupé (HTTP 503), même après une nouvelle tentative automatique. Réessayez dans quelques instants ; votre saisie est conservée.",
            ),
            (_, Some("physical_provider_limited")) => Some(
                "MusicBrainz limite les requêtes (HTTP 429). Patientez avant de réessayer ; votre saisie est conservée.",
            ),
            (_, Some("physical_provider_network")) => Some(
                "Impossible de joindre MusicBrainz. Vérifiez la connexion réseau, ou continuez la saisie manuellement.",
            ),
            (_, Some("physical_provider_invalid_response")) => Some(
                "La réponse de MusicBrainz est invalide. Réessayez plus tard, ou continuez la saisie manuellement.",
            ),
            (_, Some("physical_cover_unavailable")) => Some(
                "Aucune pochette n’est disponible pour cette édition ni pour cet album. Vous pouvez importer une photo.",
            ),
            (_, Some("physical_discogs_unlinked")) => Some(
                "MusicBrainz ne fournit pas de lien unique vers cette édition sur Discogs. Renseignez son ID Discogs dans Identification en ligne et revente.",
            ),
            (_, Some("physical_provider_failed")) => Some(
                "Le fournisseur n’a pas répondu. Vérifiez l’édition puis réessayez, ou continuez la saisie manuellement.",
            ),
            (_, Some("physical_invalid")) => Some(
                "Opération refusée : vérifiez les champs, les photos, les composants et les prêts en cours. Les données enregistrées sont conservées.",
            ),
            _ => None,
        };
        if let Some(message) = message {
            return message.into();
        }
    }

    if method == "POST" && path == "/api/me/v1/search/editor" && code == Some("invalid_query") {
        return match detail.and_then(|value| value["error"]["message"].as_str()) {
            Some("Missing numeric value." | "a field needs something after the colon") => "Une condition ne contient pas de valeur. Complétez les champs avant de lancer la recherche.",
            Some("Unknown visual field." | "Unknown visual rule field.") => "Un champ de cette règle n’est pas pris en charge par ce moteur. Mettez à jour puis redémarrez Aède.",
            Some("The condition cannot be represented without changing its meaning.") => "La comparaison choisie ne correspond pas au champ. Sélectionnez de nouveau le champ et sa comparaison.",
            _ => "Aède n’a pas pu valider la règle graphique. Vérifiez les champs, les comparaisons et les valeurs ; aucune collection n’a été modifiée.",
        }.into();
    }
    if method == "POST" && path == "/api/me/v1/exports/plan" && code == Some("store_busy") {
        return "Aède enregistre encore des données. La préparation de la copie n’a pas pu aboutir ; aucun fichier n’a été copié. Réessayez après la fin de l’opération en cours.".into();
    }
    match code {
        Some("reattachment_refused") => return "Réassociation refusée : vérifiez la destination. Elle doit correspondre au même type d’élément et ne pas contenir de données personnelles incompatibles.".into(),
        Some("reattachment_forget_refused") => return "Ces données ne peuvent plus être supprimées depuis ce rapport. Actualisez la liste.".into(),
        Some("reattachment_changed") => return "Les données ont changé. Demandez une nouvelle confirmation avant de continuer.".into(),
        Some("reattachment_filtered") => return "La réassociation n’est pas disponible avec un filtrage parental des artistes.".into(),
        Some("analysis_archive_scope") => return "Ce rapport ne peut pas être copié pour cet album. Vérifiez que ses fichiers correspondent aux albums du même dossier d’artiste.".into(),
        Some("analysis_archive_failed") => return "Impossible de copier le rapport dans le dossier musical. Vérifiez les droits d’accès et les fichiers déjà présents.".into(),
        Some("music_group_changed") => return "La liste musicale a changé. Rechargez sa première page.".into(),
        _ => {},
    }
    if matches!(path, "/api/v1/analysis/eac" | "/api/admin/v1/analysis/eac")
        && code == Some("eac_unavailable")
    {
        return "Les journaux EAC ou leurs fichiers ne sont plus accessibles. Actualisez l’album."
            .into();
    }
    if path == "/api/admin/v1/artist-artwork" {
        match code {
            Some("artwork_exists") => {
                return "Un visuel est déjà enregistré. Actualisez le diagnostic.".into();
            }
            Some("artist_folder_unavailable") => return NO_ARTWORK_FOLDER.into(),
            Some("artwork_storage") => {
                return "Aède n’a pas pu enregistrer l’image et son attribution.".into();
            }
            _ => {}
        }
    }
    if path == "/api/admin/v1/label-logo" {
        match code {
            Some("artwork_candidate_expired") => return "Cet aperçu a expiré. Relancez la recherche.".into(),
            Some("artwork_provider_failed") => return "La recherche de visuels n’a pas abouti. Vérifiez les sources externes ou réessayez.".into(),
            Some("artwork_exists") => return "Un visuel est déjà enregistré. Actualisez le diagnostic.".into(),
            Some("artist_folder_unavailable") => return NO_ARTWORK_FOLDER.into(),
            Some("artwork_storage") => return "Aède n’a pas pu enregistrer l’image et son attribution.".into(),
            Some("label_logo_invalid_image") => {
                return "Choisissez une image PNG ou JPEG de 1 Mio maximum.".into();
            }
            Some("label_logo_lookup") => {
                return "La recherche de logo n’a pas abouti. Réessayez ou importez une image."
                    .into();
            }
            Some("label_logo_changed" | "label_not_found") => {
                return "L’identité a changé dans Aède. Actualisez le diagnostic.".into();
            }
            Some("label_logo_storage") => return "Aède n’a pas pu enregistrer le logo.".into(),
            _ => {}
        }
    }
    if path == "/api/admin/v1/file-tags/identify" {
        match code {
            Some("file_tags_acoustid_key_required") => return "Le moteur Aède utilisé n’a pas de clé d’application AcoustID. Mettez à jour le moteur local ou vérifiez la configuration du serveur Aède.".into(),
            Some("file_tags_fpcalc_required") => return "Installez Chromaprint (fpcalc) sur la machine qui exécute Aède pour calculer l’empreinte sonore.".into(),
            Some("file_tags_fingerprint_failed") => return "Chromaprint n’a pas pu analyser ce fichier : vérifiez le format, sa durée et son accès. Aucun fichier n’a été modifié.".into(),
            Some("file_tags_acoustid_unavailable") => return "Impossible de joindre AcoustID. Réessayez la recherche plus tard ; les fichiers restent inchangés.".into(),
            Some("file_tags_musicbrainz_unavailable") => return "Impossible de récupérer les éditions MusicBrainz. Réessayez plus tard.".into(),
            Some("file_tags_acoustid_refused") => return "AcoustID a refusé la recherche. Vérifiez les deux clés configurées.".into(),
            Some("file_tags_acoustid_application_key_invalid") => return "AcoustID refuse la clé d’application du moteur Aède utilisé. Mettez à jour le moteur local ou vérifiez la configuration du serveur Aède.".into(),
            Some("file_tags_acoustid_user_key_invalid") => return "AcoustID refuse la clé utilisateur. Vérifiez celle affichée sur votre compte AcoustID et renseignez-la dans Paramètres → Sources externes ou sur le serveur Aède utilisé.".into(),
            Some("file_tags_acoustid_user_key_required") => return "AcoustID exige la clé utilisateur. Renseignez-la dans Paramètres → Sources externes ou sur le serveur Aède utilisé.".into(),
            _ => {},
        }
    }
    if path == "/api/admin/v1/file-tags/write" && code == Some("file_tags_approval_required") {
        return "Le mot de passe de l’administrateur principal est requis ou incorrect. Votre compte reste connecté.".into();
    }
    if path.starts_with("/api/admin/v1/file-tags/") && code == Some("file_tags_refused") {
        return "Modification des tags refusée. Rechargez les fichiers et vérifiez les champs, les formats et leur accès en écriture ; les originaux sont conservés.".into();
    }
    if path == "/api/admin/v1/library-tools/acoustid" {
        match code {
            Some("acoustid_key_required") => return "Le moteur Aède utilisé n’a pas de clé d’application AcoustID. Mettez à jour le moteur local ou vérifiez la configuration du serveur Aède.".into(),
            Some("acoustid_user_key_required") => return "Ajoutez votre clé utilisateur AcoustID dans Préférences → Sources externes (ou sur le serveur Aède utilisé).".into(),
            Some("acoustid_key_refused") => return "AcoustID a refusé la clé d’application du moteur Aède utilisé. Aucune de ces pistes n’a été ajoutée.".into(),
            Some("acoustid_user_key_refused") => return "AcoustID a refusé votre clé utilisateur. Vérifiez-la, puis réessayez. Aucune de ces pistes n’a été ajoutée.".into(),
            Some("acoustid_fpcalc_required") => return "Installez Chromaprint (fpcalc) sur la machine qui exécute Aède pour calculer l’empreinte sonore.".into(),
            Some("acoustid_refused") => return "AcoustID a refusé ces pistes. Aucune n’a été ajoutée.".into(),
            Some("acoustid_rate_limited") => return "AcoustID demande d’attendre avant d’envoyer d’autres pistes. Réessayez plus tard.".into(),
            Some("acoustid_unavailable" | "acoustid_response") => return "AcoustID n’a pas confirmé la réception. Ces pistes restent proposées et peuvent être renvoyées plus tard.".into(),
            Some("acoustid_ledger_unavailable") => return "Le registre des envois AcoustID est illisible. Rien n’a été envoyé et le registre est conservé.".into(),
            Some("acoustid_ledger_not_saved") => return "AcoustID a reçu les pistes, mais Aède n’a pas pu l’enregistrer. Elles peuvent encore être proposées.".into(),
            Some("maintenance_filtered_account") => return "Cette opération demande un administrateur sans filtrage de la bibliothèque.".into(),
            _ => {},
        }
    }
    if path.starts_with("/api/admin/v1/library-tools/") || path == "/api/me/v1/backup" {
        match code {
            Some("integrity_unavailable") => return "Les références d’intégrité sont illisibles ou indisponibles. Actualisez le rapport et consultez le diagnostic ; aucune référence ne doit être remplacée.".into(),
            Some("library_maintenance_busy") => return "Une tâche Aède est en cours. Attendez sa fin ou arrêtez-la avant d’oublier des données.".into(),
            Some("integrity_filtered_account" | "maintenance_filtered_account") => return "Cette opération demande un administrateur sans filtrage de la bibliothèque.".into(),
            Some("credit_artist_mbid_invalid") => return "Identifiant MusicBrainz invalide : indiquez un UUID ou le lien MusicBrainz d’un artiste, ou laissez ce champ vide.".into(),
            Some("library_tools_changed" | "account_backup_changed") => return "Les données ont changé. Actualisez puis vérifiez de nouveau l’aperçu avant de confirmer.".into(),
            Some("disc_names_unsupported") => return "Cet album ne vient pas d’un disque. Modifiez les tags de ses fichiers.".into(),
            Some("film_chapters_unsupported") => return "Ce fichier n’a pas de chapitres lisibles comme des pistes.".into(),
            Some("library_restore_busy") => return "Arrêtez la lecture et les tâches Aède en cours avant de restaurer la bibliothèque.".into(),
            Some("library_tools_unavailable" | "account_backup_unavailable") => return "Aède ne peut pas lire ou enregistrer ces données. Consultez le diagnostic ; les données existantes doivent être préservées.".into(),
            Some("library_tools_refused" | "account_backup_refused") => return "Opération refusée par Aède. Vérifiez le format du document, les identités et les champs renseignés.".into(),
            _ => {},
        }
    }

    if let Some(message) = busy_failure(status, code) {
        return message.into();
    }
    if method == "GET" && matches!(path, "/api/me/v1/folders" | "/api/me/v1/folders/content") {
        match (status, code) {
            (404, Some("library_file_missing")) => {
                return "Ce fichier n’est plus à cet emplacement. Vérifiez le disque, puis actualisez la bibliothèque."
                    .into();
            }
            (403, Some("library_folder_denied")) => {
                return "Accès au dossier ou au fichier refusé. Vérifiez ses droits d’accès."
                    .into();
            }
            (409, Some("library_folders")) if path == "/api/me/v1/folders/content" => {
                return "Le fichier a changé. Actualisez le dossier.".into();
            }
            (409, Some("library_folders")) => {
                return "Le dossier a changé ; actualisez la vue.".into();
            }
            _ => {}
        }
    }
    let parental = match code {
        Some("parental_outside_schedule") => Some("Cette plage horaire n’autorise pas l’écoute."),
        Some("parental_daily_limit") => Some("La durée d’écoute maximale du jour est atteinte."),
        Some("parental_weekly_limit") => {
            Some("La durée d’écoute maximale de la semaine est atteinte.")
        }
        Some("parental_radio_blocked") => Some("L’accès aux radios est interdit pour ce compte."),
        Some("parental_podcast_blocked") => Some("Ce podcast est masqué pour ce compte."),
        Some("parental_artist_blocked") => Some("Cet artiste est masqué pour ce compte."),
        Some("parental_policy_unavailable") => {
            Some("Le contrôle parental ne peut pas être vérifié. Reconnectez Aède.")
        }
        Some("parental_locked") => {
            Some("Ce compte est verrouillé par son administrateur responsable.")
        }
        Some("parental_administrator_required") => {
            Some("Connectez un compte administrateur pour verrouiller ces règles.")
        }
        Some("parental_conflict") => {
            Some("Ces règles ont été modifiées ailleurs. Actualisez avant d’enregistrer.")
        }
        _ => None,
    };
    if let Some(message) = parental {
        return message.into();
    }
    if status == 500 && code == Some("user_unavailable") {
        return "Les données personnelles ne peuvent pas être lues par Aède. Vérifiez la compatibilité de sa version.".into();
    }
    if method == "POST" && path == "/api/admin/v1/contributor-portrait" {
        let message = match (status, code) {
            (502, Some("contributor_portrait_lookup")) => {
                Some("Impossible de rechercher le portrait sur MusicBrainz ou Wikidata.")
            }
            (502, Some("contributor_portrait_download")) => Some(
                "Wikimedia Commons n’a pas fourni d’image JPEG ou PNG avec une attribution vérifiable, ou le téléchargement a échoué.",
            ),
            (500, Some("contributor_portrait_storage")) => {
                Some("Aède n’a pas pu enregistrer le portrait. Consultez son journal.")
            }
            _ => None,
        };
        if let Some(message) = message {
            return message.into();
        }
    }
    if method == "GET" && (path == "/api/me/v1/m3u-files" || super::library_playlist_path(path)) {
        let message = match (status, code) {
            (404, Some("m3u_file_not_found")) => {
                Some("Ce fichier M3U n’est plus présent dans vos dossiers. Actualisez la liste.")
            }
            (409, Some("m3u_files_changed")) => {
                Some("Le fichier ou les dossiers M3U ont changé. Actualisez la liste.")
            }
            (413, Some("m3u_files_too_large")) => {
                Some("L’inventaire ou le fichier M3U dépasse les limites de lecture.")
            }
            (422, Some("m3u_text_invalid")) => {
                Some("Ce fichier M3U doit être un texte UTF-8 sans caractère NUL.")
            }
            (422, Some("m3u_path_invalid")) => {
                Some("Le chemin d’un fichier M3U n’est pas un texte UTF-8 valide ou est trop long.")
            }
            (503, Some("m3u_files_timeout")) => {
                Some("L’inventaire M3U a pris trop de temps. Vérifiez vos disques et réessayez.")
            }
            (503, Some("m3u_file_unavailable")) => {
                Some("Ce fichier M3U est momentanément illisible. Réessayez.")
            }
            _ => None,
        };
        if let Some(message) = message {
            return message.into();
        }
    }
    if status == 404
        && method == "GET"
        && path == "/api/v1/presentation/tracks"
        && code == Some("not_found")
    {
        return "Mettez à jour puis redémarrez Aède pour afficher les disques et pistes de cet album.".into();
    }
    if status == 409
        && method == "PUT"
        && path == "/api/me/v1/radio-note"
        && code == Some("radio_note_changed")
    {
        return "La note a changé. Actualisez-la avant de réessayer.".into();
    }
    if status == 409
        && ((method == "PUT" && create_only) || method == "PATCH")
        && path == "/api/me/v1/collection"
        && code == Some("collection_exists")
    {
        return "Une collection porte déjà ce nom. Choisissez un autre nom.".into();
    }
    match status {
        400 | 422 => "Aède a refusé les paramètres de cette requête.".into(),
        500..=599 if !matches!(status, 503) => "Erreur interne du serveur Aède.".into(),
        _ => failure(status),
    }
}

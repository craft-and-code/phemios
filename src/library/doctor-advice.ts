import { t } from "../i18n";
import type { DoctorIssue } from "./doctor";

/** What was found and what can be done about it, for findings that need no value. */
const advice: Record<string, string> = {
  missing_title:
    "Aucun titre dans les tags : le nom du fichier est affiché. Ajoutez un titre dans l’éditeur de tags.",
  missing_artist:
    "Aucun artiste dans les tags : cette piste n’apparaît dans aucune discographie. Ajoutez l’artiste dans l’éditeur de tags.",
  missing_album:
    "Aucun album dans les tags : cette piste apparaît seulement dans Pistes. Ajoutez l’album dans l’éditeur de tags.",
  missing_date:
    "Aucune année dans les tags : cette piste est absente des filtres par année et des décennies.",
  missing_track_number:
    "Aucun numéro de piste : l’ordre de lecture de l’album peut être incorrect. Ajoutez le numéro dans l’éditeur de tags.",
  missing_duration:
    "La durée n’a pas pu être lue. Le fichier est peut-être endommagé : vérifiez qu’il se lit jusqu’au bout.",
  duplicate_track:
    "Le titre, l’artiste et la durée concordent. C’est normal quand un enregistrement figure sur plusieurs éditions. Comparez les fichiers avant d’en supprimer un.",
  same_audio:
    "Aède a relevé la même empreinte acoustique pour ces fichiers. Vérifiez leur contenu audio avant de conclure à un doublon.",
  duplicate_album:
    "Deux dossiers contiennent cet album dans la même qualité. Comparez-les avant d’en supprimer un.",
  other_edition: "Vous conservez cet album dans deux formats. Il n’y a rien à corriger.",
  md5_mismatch:
    "L’audio décodé ne correspond pas à la signature inscrite dans le fichier. Le fichier est peut-être endommagé, ou sa signature est obsolète. Contrôlez son intégrité.",
  incomplete_album:
    "Il manque des pistes ou des disques d’après la numérotation. Ignorez ce message si vous n’en conservez qu’une partie.",
  mixed_quality:
    "Les fichiers de cet album n’ont pas tous le même format. C’est courant pour un coffret.",
  missing_cover:
    "Aucune pochette n’a été trouvée dans les fichiers ni dans le dossier. Ajoutez-en une dans l’éditeur de tags.",
  suspicious_year:
    "L’année indiquée dans les tags est peu vraisemblable. Vérifiez-la dans l’éditeur de tags.",
  damaged_audio:
    "Un contrôle a trouvé de l’audio endommagé dans ce fichier. Restaurez une copie saine ou extrayez-le à nouveau.",
  same_artist_maybe:
    "Ces deux noms désignent peut-être le même artiste. Si c’est le cas, utilisez la même orthographe dans l’éditeur de tags.",
  source_disagrees:
    "Une source en ligne et vos tags divergent. Vos tags sont conservés ; comparez les valeurs sur la fiche.",
  sources_disagree:
    "Deux sources en ligne se contredisent. Comparez leurs valeurs et leur provenance sur la fiche.",
  source_needs_review:
    "Une source en ligne propose une correspondance incertaine. Examinez-la dans les sources de la fiche.",
  source_identity_conflict:
    "La correspondance en ligne n’a pas la même identité que vos tags. Vérifiez-la dans les sources de la fiche.",
  incomplete_source_credits:
    "Certains crédits n’ont pas encore été recherchés. Ouvrez Couverture des crédits pour continuer.",
  orphaned_relation_annotation:
    "Votre note est conservée, mais la relation correspondante a disparu. Consultez vos liens annotés dans Relations.",
};

/** Discs and videos rarely carry these tags, so Aède reports their absence as information. */
const routineAdvice: Record<string, string> = {
  missing_title:
    "Ce disque ou cette vidéo ne nomme pas la piste. C’est courant. Pour la nommer, utilisez la page de l’album pour un disque ou l’éditeur de tags pour une vidéo.",
  missing_artist:
    "Ce disque ou cette vidéo n’indique pas l’artiste. C’est courant, mais la piste n’apparaît dans aucune discographie.",
  missing_album:
    "Cette vidéo n’appartient à aucun album. C’est courant : vous la trouverez dans Pistes.",
};

/** Names Aède gives to the compared values. */
const fields: Record<string, string> = {
  "release type": "type d’édition",
  "first release date": "première parution",
  "begin date": "date de début",
  "end date": "date de fin",
  date: "date",
  label: "label",
  type: "type",
  area: "lieu",
  title: "titre",
  album: "album",
  recording: "enregistrement",
  artists: "artistes",
};
const sources: Record<string, string> = {
  musicbrainz: "MusicBrainz",
  discogs: "Discogs",
  acoustid: "AcoustID",
  wikidata: "Wikidata",
};
const named = (names: Record<string, string>, key: string) =>
  Object.hasOwn(names, key) ? names[key]! : key;

/** Prefer a sentence that quotes the finding; fall back when a value is not supplied. */
function specific(issue: DoctorIssue): string | undefined {
  const facts = issue.facts;
  const has = (...keys: string[]) => keys.every((key) => Object.hasOwn(facts, key));
  switch (issue.type) {
    case "suspicious_year":
      if (has("year"))
        return t("Les tags indiquent l’année {0}. Vérifiez-la dans l’éditeur de tags.", facts.year);
      break;
    case "incomplete_album":
      if (has("disc", "missing_tracks"))
        return t(
          "Disque {0} : pistes manquantes d’après la numérotation : {1}. Ignorez ce message si vous n’en conservez qu’une partie.",
          facts.disc,
          facts.missing_tracks,
        );
      if (has("disc", "missing_count"))
        return t(
          "Disque {0} : pistes manquantes d’après le total annoncé, au moins {1}. Ignorez ce message si vous n’en conservez qu’une partie.",
          facts.disc,
          facts.missing_count,
        );
      if (has("missing_discs"))
        return t(
          "Disques manquants d’après la numérotation : {0}. Ignorez ce message si vous n’en conservez qu’une partie.",
          facts.missing_discs,
        );
      break;
    case "duplicate_track":
      if (has("tracks") && facts.tracks !== "1")
        return t(
          "Pistes présentes sur chacune de ces éditions : {0}. C’est normal pour une compilation ou un coffret. Comparez les fichiers avant d’en supprimer un.",
          facts.tracks,
        );
      break;
    case "source_disagrees":
      if (has("source", "field", "value", "local_value"))
        return t(
          "{0} et vos tags divergent ({1}) : « {2} » en ligne, « {3} » dans vos tags. Vos tags sont conservés.",
          named(sources, facts.source!),
          t(named(fields, facts.field!)),
          facts.value,
          facts.local_value,
        );
      break;
    case "sources_disagree":
      if (has("source", "other_source", "field", "value", "other_value"))
        return t(
          "Deux sources se contredisent ({0}) : « {1} » selon {2}, « {3} » selon {4}.",
          t(named(fields, facts.field!)),
          facts.value,
          named(sources, facts.source!),
          facts.other_value,
          named(sources, facts.other_source!),
        );
      break;
  }
  return undefined;
}

/** Present a finding by its stable code. The raw engine detail stays available separately. */
export function doctorIssueAdvice(issue: DoctorIssue): string {
  const exact = specific(issue);
  if (exact) return exact;
  if (issue.severity === "info" && Object.hasOwn(routineAdvice, issue.type))
    return t(routineAdvice[issue.type]!);
  return Object.hasOwn(advice, issue.type)
    ? t(advice[issue.type]!)
    : t("Consultez le détail technique fourni par Aède.");
}

/** Every sentence and name above, so a test can require a translation of each one. */
export const doctorMessages = [advice, routineAdvice, fields].flatMap((group) =>
  Object.values(group),
);

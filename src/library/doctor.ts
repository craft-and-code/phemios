import { locale, t } from "../i18n";
import { parseDiagnosis, type Page } from "./statistics";
export type Severity = "error" | "warning" | "info";
export interface DoctorIssue {
  type: string;
  label: string;
  severity: Severity;
  detail: string;
  files: string[];
  file_count: number;
  files_truncated: boolean;
}
/** Validate diagnostic pages before showing findings; no repair is implied by a diagnosis. */
export function parseDoctor(value: unknown, offset: number) {
  const diagnosis = parseDiagnosis(value);
  const raw = value as Record<string, unknown>;
  const count = (v: unknown): number => {
    if (typeof v !== "number" || !Number.isSafeInteger(v) || v < 0)
      throw new Error(t("Pagination Doctor invalide."));
    return v;
  };
  const total = count(raw.total),
    limit = count(raw.limit),
    scanned_at = count(raw.scanned_at);
  if (
    count(raw.offset) !== offset ||
    limit !== 50 ||
    !Array.isArray(raw.items) ||
    raw.items.length !== Math.min(limit, Math.max(0, total - offset))
  )
    throw new Error(t("Pagination Doctor incohérente."));
  const items: DoctorIssue[] = raw.items.map((value: unknown) => {
    if (!value || typeof value !== "object") throw new Error(t("Diagnostic Doctor invalide."));
    const row = value as Record<string, unknown>;
    if (
      typeof row.type !== "string" ||
      typeof row.label !== "string" ||
      typeof row.detail !== "string" ||
      !["error", "warning", "info"].includes(String(row.severity)) ||
      typeof row.files_truncated !== "boolean" ||
      !Array.isArray(row.files) ||
      row.files.length > 20 ||
      row.files.some((file: unknown) => typeof file !== "string")
    )
      throw new Error(t("Diagnostic Doctor invalide."));
    const file_count = count(row.file_count);
    if (row.files.length !== Math.min(20, file_count) || row.files_truncated !== file_count > 20)
      throw new Error(t("Aperçu des fichiers Doctor incomplet."));
    return {
      type: row.type,
      label: row.label,
      detail: row.detail,
      severity: row.severity as Severity,
      files: row.files as string[],
      file_count,
      files_truncated: row.files_truncated,
    };
  });
  if (total !== diagnosis.summary.error + diagnosis.summary.warning + diagnosis.summary.info)
    throw new Error(t("Résumé Doctor incohérent."));
  const page: Page<DoctorIssue> = { items, total, limit, offset, scanned_at };
  return { ...diagnosis, ...page };
}
export const severityLabels: Record<Severity, string> = {
  error: "Erreurs",
  warning: "Avertissements",
  info: "Informations",
};
export const issueLabels: Record<string, string> = {
  missing_title: "Titre manquant",
  missing_artist: "Artiste manquant",
  missing_album: "Piste sans album renseigné",
  missing_date: "Année manquante",
  missing_track_number: "Numéro de piste manquant",
  missing_duration: "Durée manquante",
  duplicate_track: "Pistes potentiellement en double",
  same_audio: "Empreinte acoustique concordante",
  duplicate_album: "Albums potentiellement en double",
  other_edition: "Autre édition",
  md5_mismatch: "MD5 audio différent",
  incomplete_album: "Album incomplet",
  mixed_quality: "Formats hétérogènes",
  missing_cover: "Pochette manquante",
  suspicious_year: "Année suspecte",
  damaged_audio: "Audio endommagé",
  same_artist_maybe: "Artistes potentiellement identiques",
  source_disagrees: "Désaccord avec les données locales",
  sources_disagree: "Désaccord entre sources",
  source_needs_review: "Source à examiner",
  source_identity_conflict: "Identité de source en conflit",
  incomplete_source_credits: "Crédits de source incomplets",
  orphaned_relation_annotation: "Annotation de relation sans correspondance",
};

const issueAdvice: Record<string, string> = {
  missing_title:
    "Aède utilise le nom du fichier comme titre. Renseignez le titre dans ses métadonnées.",
  missing_artist: "Renseignez l’artiste dans les métadonnées du fichier.",
  missing_album: "Renseignez l’album dans les métadonnées pour y rattacher cette piste.",
  missing_date: "Aucune année exploitable dans les métadonnées du fichier.",
  missing_track_number:
    "Renseignez le numéro de piste pour rétablir l’ordre de lecture de l’album.",
  missing_duration:
    "Aède n’a pas pu déterminer la durée. Vérifiez que le fichier se lit et contrôlez son intégrité.",
  duplicate_track:
    "Le titre, l’artiste et la durée sont proches. Comparez les fichiers avant de conclure à un doublon.",
  same_audio:
    "Aède a relevé la même empreinte acoustique pour ces fichiers. Vérifiez leur contenu audio avant de conclure à un doublon.",
  duplicate_album:
    "Plusieurs copies de cet album ont une qualité comparable. Comparez les éditions avant d’en retirer une.",
  other_edition:
    "La bibliothèque contient une autre version de cet album avec un encodage ou une qualité différente.",
  md5_mismatch:
    "L’empreinte MD5 de l’audio décodé diffère de celle inscrite dans le fichier. Contrôlez son intégrité.",
  incomplete_album:
    "Il manque des pistes ou des disques d’après la numérotation. Vérifiez le coffret et ses métadonnées.",
  mixed_quality: "Les fichiers de cet album n’ont pas tous les mêmes caractéristiques audio.",
  missing_cover: "Aède n’a trouvé aucune pochette pour cet album.",
  suspicious_year: "Vérifiez l’année indiquée dans les métadonnées du fichier.",
  damaged_audio:
    "Un contrôle a signalé un fichier endommagé. Vérifiez-le et restaurez une copie saine si nécessaire.",
  same_artist_maybe:
    "Deux noms semblent désigner le même artiste. Vérifiez son identité avant de regrouper les noms.",
  source_disagrees:
    "Une source externe et les métadonnées locales divergent. Vérifiez la fiche et sa provenance.",
  sources_disagree:
    "Des sources externes se contredisent. Consultez leur provenance pour comparer les valeurs.",
  source_needs_review:
    "Vérifiez la source dans la fiche avant de retenir les informations proposées.",
  source_identity_conflict:
    "L’identité de la source ne concorde pas avec celle de la fiche. Vérifiez la correspondance.",
  incomplete_source_credits:
    "La recherche des crédits est incomplète. Ouvrez Couverture des crédits pour repérer les recherches à lancer.",
  orphaned_relation_annotation:
    "Aède conserve l’annotation, mais le lien correspondant a disparu. Consultez vos liens annotés dans Relations.",
};

/** Present actionable text by stable issue code. Keep the raw detail available separately. */
export function doctorIssueAdvice(issue: DoctorIssue): string {
  const advice = Object.hasOwn(issueAdvice, issue.type) ? issueAdvice[issue.type] : undefined;
  if (locale() === "en" && issue.type !== "same_audio") return issue.detail;
  if (issue.type === "suspicious_year") {
    const year = /^year announced: (\d+)$/.exec(issue.detail)?.[1];
    if (year) return t("Année indiquée : {0}. Vérifiez les métadonnées du fichier.", year);
  }
  return advice ? t(advice) : t("Consultez le détail technique fourni par Aède.");
}

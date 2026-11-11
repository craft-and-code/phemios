import type { PlayableSelection } from "./playback-selection";
import { t } from "../i18n";
export interface TransferOptions {
  format: "original" | "mp3" | "aac" | "opus" | "flac" | "wav";
  verify: boolean;
  replace: boolean;
  includeExcluded?: boolean;
  includeExtras?: boolean;
}
export interface TransferPreview {
  omitted?: number;
  id: string;
  tracks: number;
  bytes: number;
  destination: string;
  destinations?: string[];
  ipod: boolean;
  files: string[];
}
export interface TransferStatus {
  phase: string;
  running: boolean;
  done?: number;
  total?: number;
  current?: string;
  file_bytes?: number;
  file_total?: number;
  error?: string;
}
/** Transfers are sets of source files; repeated queue occurrences must not copy/convert the same file again. */
export function addTransferSelection(
  existing: readonly PlayableSelection[],
  added: readonly PlayableSelection[],
): PlayableSelection[] {
  const rows = new Map(existing.map((row) => [row.reference, row]));
  for (const row of added) rows.set(row.reference, row);
  if (rows.size > 4096) throw Error(t("Sélection limitée à 4096 pistes."));
  return [...rows.values()];
}
/** Overall progress counts completed tracks plus the currently downloaded original, never a false completed copy. */
export function transferProgress(status: TransferStatus): number {
  if (!status.total || status.total <= 0) return 0;
  return Math.max(0, Math.min(1, (status.done ?? 0) / status.total));
}
export const transferPhases: Readonly<Record<string, string>> = {
  idle: "Aucun transfert en cours.",
  preparing: "Préparation du transfert…",
  downloading: "Récupération de l’original…",
  copying: "Copie et vérification…",
  ipod: "Mise à jour de l’iPod…",
  mtp: "Transfert MTP…",
  complete: "Transfert terminé.",
  failed: "Le transfert a échoué.",
  canceled: "Transfert arrêté.",
};

/** Keep native diagnostic detail while presenting known publication refusals in the UI language. */
export function transferError(message: string): string {
  if (!message.includes("cannot safely publish a new output (filesystem hard links required;"))
    return message;
  return `${t("La destination refuse la publication protégée des nouveaux fichiers. Choisissez un autre volume, ou cochez « Autoriser le remplacement des fichiers existants » pour utiliser le mode compatible. Cette option peut écraser les fichiers du même nom.")}\n\n${t("Diagnostic technique : {0}", message)}`;
}

/** Validate the server's ordered export partition; preference evaluation remains in Aède. */
export function selectedExportReferences(
  raw: unknown,
  requested: readonly string[],
  includeExcluded = false,
): string[] {
  const plan = raw as { items?: { reference?: unknown }[]; omitted_references?: unknown[] };
  if (
    !plan ||
    !Array.isArray(plan.items) ||
    (!includeExcluded && !Array.isArray(plan.omitted_references)) ||
    (plan.omitted_references !== undefined && !Array.isArray(plan.omitted_references))
  )
    throw Error(t("Plan de copie invalide."));
  const omitted = plan.omitted_references ?? [];
  if (
    new Set(requested).size !== requested.length ||
    new Set(omitted).size !== omitted.length ||
    omitted.some((ref) => typeof ref !== "string" || !requested.includes(ref)) ||
    (includeExcluded && omitted.length)
  )
    throw Error(t("Plan de copie invalide."));
  const kept = requested.filter((ref) => !omitted.includes(ref));
  if (kept.length !== plan.items.length || kept.some((ref, i) => plan.items![i]?.reference !== ref))
    throw Error(t("Plan de copie invalide."));
  return kept;
}

/** Leave room for the export envelope in Aède's bounded JSON request, including UTF-8 paths. */
export function exportReferenceBatches(references: readonly string[]): string[][] {
  const batches: string[][] = [];
  let batch: string[] = [],
    bytes = 100;
  for (const reference of references) {
    const size = new TextEncoder().encode(JSON.stringify(reference)).byteLength + 1;
    if (size + 100 > 14 * 1024) throw Error(t("Référence de transfert trop grande."));
    if (batch.length === 200 || bytes + size > 14 * 1024) {
      batches.push(batch);
      batch = [];
      bytes = 100;
    }
    batch.push(reference);
    bytes += size;
  }
  if (batch.length) batches.push(batch);
  return batches;
}

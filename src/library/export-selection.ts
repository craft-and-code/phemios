import { requestAede } from "../platform/desktop";
import { referenceSource, type SourceId } from "./sources";
import type { AccountSession } from "./server";
import type { PlayableSelection } from "./playback-selection";
import { exportReferenceBatches, selectedExportReferences } from "./transfers";
import { t } from "../i18n";
/** Retain originals for an explicit override; Aède alone evaluates the visible export partition. */
export async function readExportSelection(
  rows: readonly PlayableSelection[],
  include: boolean,
  ownerFor: (source: SourceId) => AccountSession | undefined,
  current: () => boolean,
): Promise<PlayableSelection[] | undefined> {
  const kept = new Set<string>();
  for (const source of new Set(rows.map((row) => referenceSource(row.reference)))) {
    const owner = ownerFor(source);
    if (!owner) throw Error(t("Connectez-vous pour sélectionner des fichiers."));
    const references = rows
      .filter((row) => referenceSource(row.reference) === source)
      .map((row) => row.reference);
    for (const batch of exportReferenceBatches(references)) {
      if (!current()) return;
      const plan = await requestAede(
        "/api/me/v1/exports/plan",
        {},
        "POST",
        { references: batch, omit_hidden: !include },
        source,
        owner,
      );
      if (!current()) return;
      for (const reference of selectedExportReferences(plan, batch, include)) kept.add(reference);
    }
  }
  return rows.filter((row) => kept.has(row.reference));
}

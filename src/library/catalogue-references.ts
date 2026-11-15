import { t } from "../i18n";
import type { Kind, CatalogueRow } from "./catalogue-page";
import { demandPage } from "./catalogue-request";
import { sourceCapabilities } from "./album-visibility";
import type { AccountSession, Snapshot } from "./server";
import { engineReference, referenceSource, type SourceId } from "./sources";

/** Resolve exact references in bounded requests independently of the client browse cache. */
export async function readCatalogueReferences<K extends Kind>(
  kind: K,
  held: { source: SourceId; owner: AccountSession; snapshot: Snapshot },
  references: readonly string[],
  current: () => boolean,
  schedule: <T>(read: () => Promise<T>) => Promise<T> = (read) => read(),
): Promise<CatalogueRow<K>[]> {
  const refs = [...new Set(references)];
  if (!refs.length || !current()) return [];
  const batched = (await sourceCapabilities(held.source, held.owner)).includes(
    "catalogue_reference_batches_v1",
  );
  const expected = new Set(refs);
  const rows: Awaited<ReturnType<typeof demandPage<K>>>["items"] = [];
  for (let offset = 0; offset < refs.length;) {
    if (!current()) return [];
    // Bound both row count and encoded URL size. A single long path remains admissible.
    let end = offset + 1;
    let size = encodeURIComponent(JSON.stringify(refs[offset])).length;
    while (batched && end < refs.length && end - offset < 50) {
      const next = encodeURIComponent(JSON.stringify(refs[end])).length + 3;
      if (size + next > 7000) break;
      size += next;
      end++;
    }
    const batch = refs.slice(offset, end);
    const page = await schedule(async () => {
      if (!current()) return;
      if (batched)
        return demandPage(
          kind,
          held.source,
          held.owner,
          held.snapshot,
          { refs: JSON.stringify(batch) },
          0,
          batch.length,
        );
      const raw = batch[0]!;
      // The native bridge routes a single ref by its qualifier before stripping it.
      const ref = held.source === "local" ? raw.replace(":", ":@phemios/local/") : raw;
      return demandPage(kind, held.source, held.owner, held.snapshot, { ref }, 0, 1);
    });
    if (!page || !current()) return [];
    for (const row of page.items) {
      const key = engineReference(row.reference, held.source);
      if (
        !expected.delete(key) ||
        !batch.includes(key) ||
        referenceSource(row.reference) !== held.source
      )
        throw new Error(t("Catalogue Aède invalide."));
      rows.push(row);
    }
    offset = end;
  }
  return rows;
}

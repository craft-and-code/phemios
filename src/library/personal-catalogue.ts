import { createMemo, type Accessor } from "solid-js";
import { t } from "../i18n";
import { demandPage, type Kind } from "./catalogue-page";
import { createDiagnosticRead } from "./diagnostic-read";
import { sourceCapabilities } from "./album-visibility";
import type { PersonalKind } from "./personal-items";
import type { AccountSession, Snapshot } from "./server";
import type { PersonalSelectionSource } from "./personal-selection";
import { engineReference, referenceSource, type SourceId } from "./sources";

interface CatalogueScope {
  source: SourceId;
  owner: AccountSession;
  snapshot: Snapshot;
}

const readReferences = <K extends Kind>(
  kind: K,
  scope: CatalogueScope,
  references: readonly string[],
) =>
  demandPage(
    kind,
    scope.source,
    scope.owner,
    scope.snapshot,
    { refs: JSON.stringify(references) },
    0,
    references.length,
  );

/** Personal views retain their own matches instead of relying on the bounded browse cache. */
export function createPersonalCatalogue(
  library: PersonalSelectionSource,
  options: {
    rated: boolean;
    kind: Accessor<PersonalKind>;
    minimum: Accessor<number>;
    maximum: Accessor<number>;
  },
) {
  const scope = createMemo(() => {
    const source = library.source(),
      owner = library.session(),
      snapshot = library.publicSnapshot?.(source);
    return owner && snapshot?.catalogueOnDemand ? { source, owner, snapshot } : false;
  });
  // Leave one of Aède's two ordinary remote slots available for the track group.
  let pendingBatch = Promise.resolve();
  function readNext<T>(read: () => Promise<T>) {
    const result = pendingBatch.then(read);
    pendingBatch = result.then(
      () => {},
      () => {},
    );
    return result;
  }
  function group<K extends Kind>(kind: K, prefix: string) {
    const references = createMemo(() => {
      const held = scope();
      if (!held || (options.kind() !== "all" && options.kind() !== kind)) return "";
      const min = options.rated ? options.minimum() : 1;
      const max = options.rated ? options.maximum() : 5;
      const matches = Object.entries(library.annotations)
        .filter(
          ([ref, value]) =>
            ref.startsWith(prefix) &&
            referenceSource(ref) === held.source &&
            (options.rated
              ? value?.rating != null && value.rating >= min && value.rating <= max
              : value?.loved),
        )
        .map(([ref]) => engineReference(ref, held.source))
        .sort();
      return matches.length ? JSON.stringify(matches) : "";
    });
    return createDiagnosticRead(
      () => {
        const held = scope();
        const keys = references();
        return held && keys ? { held, keys } : false;
      },
      async ({ held, keys }, admission) => {
        const refs: string[] = JSON.parse(keys);
        const batched = (await sourceCapabilities(held.source, held.owner)).includes(
          "catalogue_reference_batches_v1",
        );
        const expected = new Set(refs);
        const rows: Awaited<ReturnType<typeof demandPage<K>>>["items"] = [];
        for (let offset = 0; offset < refs.length;) {
          if (!admission.current()) return [];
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
          const page = await readNext(async () => {
            if (!admission.current()) return;
            return batched
              ? readReferences(kind, held, batch)
              : demandPage(kind, held.source, held.owner, held.snapshot, { ref: batch[0]! }, 0, 1);
          });
          if (!page || !admission.current()) return [];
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
      },
    );
  }
  const artists = group("artists", "artist:"),
    albums = group("albums", "release:");
  return {
    active: () => !!scope(),
    artists,
    albums,
    pending: () => artists.pending() || albums.pending(),
    error: () => [artists.error(), albums.error()].filter(Boolean).join(" · "),
    retry: () => {
      if (artists.error()) void artists.refetch();
      if (albums.error()) void albums.refetch();
    },
  };
}

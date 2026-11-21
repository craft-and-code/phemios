import { createPersonalLabels } from "./personal-labels";
import { createMemo, type Accessor } from "solid-js";
import type { Kind } from "./catalogue-page";
import { readCatalogueReferences } from "./catalogue-references";
import { createDiagnosticRead } from "./diagnostic-read";
import type { PersonalKind } from "./personal-items";
import type { PersonalSelectionSource } from "./personal-selection";
import { engineReference, referenceSource } from "./sources";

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
        return readCatalogueReferences(kind, held, JSON.parse(keys), admission.current, readNext);
      },
      options.rated ? { retainWithin: ({ held }) => held } : undefined,
    );
  }
  const artists = group("artists", "artist:"),
    albums = group("albums", "release:");
  const labels = createPersonalLabels(library, options, readNext);
  return {
    active: () => !!scope(),
    artists,
    albums,
    labels,
    pending: () => artists.pending() || albums.pending() || labels.pending(),
    error: () => [artists.error(), albums.error(), labels.error()].filter(Boolean).join(" · "),
    retry: () => {
      if (artists.error()) void artists.refetch();
      if (albums.error()) void albums.refetch();
      if (labels.error()) void labels.refetch();
    },
  };
}

import { createMemo, createSignal, onCleanup } from "solid-js";
import { createDiagnosticRead } from "./diagnostic-read";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import type { Album } from "./types";
import type { AccountSession, Snapshot } from "./server";
import { readCatalogueReferences } from "./catalogue-references";
import { engineReference } from "./sources";
import type { SourceId } from "./sources";
export interface CollectionAlbumScope {
  name: string;
  id?: string | undefined;
  session: AccountSession;
  source: SourceId;
  albums: readonly Album[];
  snapshot?: Snapshot | undefined;
  policy?: string;
}
/** Resolve only references admitted by the captured catalog; never substitute the whole library. */
export function createCollectionAlbums(
  scope: () => CollectionAlbumScope | false,
  request: typeof requestAede = requestAede,
) {
  const [version, setVersion] = createSignal(0);
  const changed = () => setVersion((value) => value + 1);
  if (typeof window !== "undefined") {
    window.addEventListener("phemios-collections-changed", changed);
    onCleanup(() => window.removeEventListener("phemios-collections-changed", changed));
  }
  const current = createMemo(scope, undefined, {
    equals: (left, right) =>
      left === right ||
      (!!left &&
        !!right &&
        left.id === right.id &&
        left.name === right.name &&
        left.source === right.source &&
        left.session === right.session &&
        left.policy === right.policy &&
        left.snapshot === right.snapshot &&
        (!!right.snapshot?.catalogueOnDemand || left.albums === right.albums)),
  });
  const identity = createMemo(
    () => {
      const held = current();
      return (
        held &&
        ([
          held.id,
          held.id ? undefined : held.name,
          held.source,
          held.session,
          held.policy,
        ] as const)
      );
    },
    undefined,
    { equals: (a, b) => a === b || (!!a && !!b && a.every((field, index) => field === b[index])) },
  );
  return createDiagnosticRead(
    () => {
      const held = current();
      return held ? { ...held, version: version(), identity: identity() } : false;
    },
    async (key, admission) => {
      const response = await request<{ items: unknown }>(
        "/api/me/v1/collection/albums",
        key.id ? { id: key.id } : { name: key.name },
        "GET",
        null,
        key.source,
        key.session,
      );
      if (!Array.isArray(response.items) || response.items.some((r) => typeof r !== "string"))
        throw new Error(t("Collection Aède invalide."));
      const refs = new Set<string>(response.items);
      const albums = key.snapshot?.catalogueOnDemand
        ? await readCatalogueReferences(
            "albums",
            { source: key.source, owner: key.session, snapshot: key.snapshot },
            [...refs].map((ref) => engineReference(ref, key.source)),
            admission.current,
          )
        : key.albums.filter((a) => refs.has(a.reference));
      if (!admission.current()) return [];
      if (albums.length !== refs.size)
        throw new Error(t("La collection a changé : resynchronisez la bibliothèque."));
      return albums;
    },
    { retainWithin: (key) => key.identity },
  );
}

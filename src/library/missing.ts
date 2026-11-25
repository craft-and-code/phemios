import { createMemo, createResource, createSignal, type Accessor, onCleanup } from "solid-js";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { referenceSource, type SourceId } from "./sources";
import type { AccountSession } from "./server";
import type { Album } from "./types";
export interface MissingAlbum {
  artist: string;
  artist_name: string;
  release_group: string;
  title: string;
  year: number | null;
  set_aside: boolean;
  source: string;
  url: string;
}
/** A missing release group is an attributed claim, never an owned release edition. */
export function parseMissing(raw: unknown): MissingAlbum {
  const row = raw as MissingAlbum;
  if (
    !row ||
    !row.artist?.startsWith("artist:") ||
    typeof row.artist_name !== "string" ||
    typeof row.title !== "string" ||
    !/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i.test(row.release_group) ||
    !(row.year === null || (Number.isSafeInteger(row.year) && row.year >= 0)) ||
    typeof row.set_aside !== "boolean" ||
    row.source !== "musicbrainz" ||
    row.url !== `https://musicbrainz.org/release-group/${row.release_group}`
  )
    throw new Error(t("Album manquant Aède invalide."));
  return row;
}
/** Presentation-only filter projection; its identity can never be sent to album/playback routes. */
export function missingAlbum(row: MissingAlbum): Album {
  return {
    reference: `missing:${row.artist}:${row.release_group}`,
    artist: row.artist,
    title: row.title,
    year: row.year,
    compilation: false,
    tags: [],
  };
}
/** Keep coherent snapshots, acknowledged decisions and transient bulk edits under one source/account scope. */
export function createMissingCatalog(
  local: Accessor<AccountSession | undefined>,
  server: Accessor<AccountSession | undefined>,
  epoch: (source: SourceId) => unknown,
) {
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const scopes = {
    local: createMemo(() => ({ session: local(), epoch: epoch("local") })),
    server: createMemo(() => ({ session: server(), epoch: epoch("server") })),
  };
  type Inventory = {
    source: SourceId;
    session: AccountSession | undefined;
    scope: ReturnType<typeof scopes.local>;
    rows: MissingAlbum[];
    error: string;
    covers: boolean;
    batch: boolean;
  };
  function sourceRead(source: SourceId) {
    const [value, { refetch, mutate }] = createResource(
      scopes[source],
      async (held, { value: previous }): Promise<Inventory> => {
        const session = held.session;
        const current = () => alive && scopes[source]() === held;
        const empty = {
          source,
          session,
          scope: held,
          rows: [] as MissingAlbum[],
          error: "",
          covers: false,
          batch: false,
        };
        const rows: MissingAlbum[] = [];
        if (!session || !current()) return empty;
        try {
          const status = await requestAede<{ capabilities: string[] }>(
            "/api/v1/status",
            {},
            "GET",
            undefined,
            source,
            session,
          );
          if (!current()) return empty;
          if (!status.capabilities?.includes("missing_studio_albums"))
            throw new Error(
              t("Mettez à jour puis redémarrez Aède pour afficher les albums manquants."),
            );
          let total: number | undefined, stamp: number | undefined;
          do {
            if (!current()) return empty;
            const page = await requestAede<{ items: unknown[]; total: number; scanned_at: number }>(
              "/api/me/v1/missing",
              { offset: String(rows.length), limit: "200", include_set_aside: "true" },
              "GET",
              undefined,
              source,
              session,
            );
            if (!current()) return empty;
            if (
              !page ||
              !Array.isArray(page.items) ||
              page.items.length > 200 ||
              !Number.isSafeInteger(page.total) ||
              page.total > 10000 ||
              page.total < rows.length + page.items.length ||
              (total !== undefined && total !== page.total) ||
              (stamp !== undefined && stamp !== page.scanned_at) ||
              (rows.length < page.total && !page.items.length)
            )
              throw new Error(t("Pagination Aède invalide."));
            total = page.total;
            stamp = page.scanned_at;
            for (const raw of page.items) {
              const row = parseMissing(raw);
              if (referenceSource(row.artist) !== source)
                throw new Error(t("Origines incompatibles."));
              rows.push(row);
            }
          } while (rows.length < total);
          if (new Set(rows.map((row) => `${row.artist}:${row.release_group}`)).size !== rows.length)
            throw new Error(t("Pagination Aède invalide."));
          return {
            source,
            session,
            scope: held,
            rows,
            error: "",
            covers: status.capabilities.includes("missing_album_covers"),
            batch: status.capabilities.includes("missing_decision_batch_v1"),
          };
        } catch (failure) {
          const retained = previous?.scope === held ? previous : empty;
          return {
            ...retained,
            error: failure instanceof Error ? failure.message : String(failure),
          };
        }
      },
      { initialValue: undefined },
    );
    return { value, refetch, mutate };
  }
  const reads = { local: sourceRead("local"), server: sourceRead("server") };
  const current = () =>
    (["local", "server"] as const).flatMap((source) => {
      // Optional source reads must not suspend the entire workspace.
      const row = reads[source].value.latest;
      return alive && row?.session && row.scope === scopes[source]() ? [row] : [];
    });
  type Pending = { scope: ReturnType<typeof scopes.local>; setAside: boolean; optimistic: boolean };
  const [pending, setPending] = createSignal(new Map<string, Pending>());
  const key = (row: MissingAlbum) => `${referenceSource(row.artist)}:${row.release_group}`;
  const pendingDecision = (row: MissingAlbum) => {
    const operation = pending().get(key(row));
    return operation?.scope === scopes[referenceSource(row.artist)]() ? operation : undefined;
  };
  async function decideMany(rows: readonly MissingAlbum[], setAside: boolean) {
    const first = rows[0];
    if (!first) return;
    const source = referenceSource(first.artist),
      session = source === "local" ? local() : server(),
      held = scopes[source]();
    const admitted = () => alive && !!session && scopes[source]() === held;
    if (!admitted()) throw new Error(t("Session invalide."));
    if (rows.some((row) => referenceSource(row.artist) !== source))
      throw new Error(t("Origines incompatibles."));
    if (rows.some(pendingDecision))
      throw new Error(t("Une modification de ces suggestions est déjà en cours."));
    const groups = [...new Set(rows.map((row) => row.release_group))];
    const operation = { scope: held, setAside, optimistic: groups.length > 1 };
    const batch = current().find((row) => row.source === source)?.batch === true;
    setPending((old) => {
      const next = new Map(old);
      for (const row of rows) next.set(key(row), operation);
      return next;
    });
    const confirmed = new Set<string>();
    try {
      for (let offset = 0; offset < groups.length; offset += batch ? 200 : 1) {
        const selected = groups.slice(offset, offset + (batch ? 200 : 1));
        if (!admitted()) throw new Error(t("Session invalide."));
        await requestAede(
          "/api/me/v1/missing",
          {},
          "PUT",
          batch
            ? { release_groups: selected, set_aside: setAside }
            : { release_group: selected[0], set_aside: setAside },
          source,
          session,
        );
        if (!admitted()) throw new Error(t("Session invalide."));
        for (const group of selected) confirmed.add(group);
      }
    } finally {
      try {
        // The engine confirms saved and refused rows, including a lost acknowledgement.
        if (admitted()) {
          reads[source].mutate((value) =>
            value?.scope === held
              ? {
                  ...value,
                  rows: value.rows.map((row) =>
                    confirmed.has(row.release_group) ? { ...row, set_aside: setAside } : row,
                  ),
                }
              : value,
          );
          await reads[source].refetch();
        }
      } finally {
        setPending((old) => {
          const next = new Map(old);
          for (const row of rows) if (next.get(key(row)) === operation) next.delete(key(row));
          return next;
        });
      }
    }
  }
  return {
    supportsCover: (artist: string) =>
      current().some(
        (row) => row.source === referenceSource(artist) && "covers" in row && row.covers,
      ),
    rows: () =>
      current().flatMap((row) =>
        row.rows.map((item) => {
          const operation = pendingDecision(item);
          return operation?.optimistic ? { ...item, set_aside: operation.setAside } : item;
        }),
      ),
    pending: (row: MissingAlbum) => !!pendingDecision(row),
    errors: () => current().flatMap((row) => (row.error ? [row.error] : [])),
    loading: () => reads.local.value.loading || reads.server.value.loading,
    refetch: () => {
      if (alive) return Promise.all([reads.local.refetch(), reads.server.refetch()]);
    },
    decideMany,
    decide: (row: MissingAlbum, setAside: boolean) => decideMany([row], setAside),
  };
}

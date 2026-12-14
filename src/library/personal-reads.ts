import { sourceCapabilities } from "./album-visibility";
import { collectionChangedEvent, type CollectionCreationScope } from "./collection-content";
import { readCollectionKindPage, type CollectionKindFilter } from "./collection-kind-filter";
import { retryAedeReadOnRecovery } from "./aede-availability";
import { t } from "../i18n";
import {
  createEffect,
  createMemo,
  createSignal,
  onCleanup,
  untrack,
  type Accessor,
} from "solid-js";
import type { Section } from "../navigation/routes";
import type { AccountSession } from "./server";
import { referenceSource, type SourceId } from "./sources";
interface Page {
  items: unknown[];
  total: number;
  tracks?: unknown;
  offset?: number;
  limit?: number;
}
export interface HistoryArtist {
  reference: string;
  name: string;
}

export interface HistoryRow {
  radio?: { name: string; station: string; visit: string; broadcasts: string[] };
  podcast?: { name: string; feed: string; episodes: string[] };
  video?: { name: string; visit: string; artist?: string; album?: string };
  track: string;
  at: number;
  ms_played: number | null;
  position_ms?: number | null;
  completed: boolean | null;
  title: string;
  release: string | null;
  artist?: string | null | undefined;
  artists?: readonly HistoryArtist[] | undefined;
  album?: string | null | undefined;
  error?: string;
}
type HistoryTrack = Pick<
  HistoryRow,
  "title" | "release" | "artist" | "artists" | "album" | "error"
>;
function sameHistoryArtists(
  previous: readonly HistoryArtist[] | undefined,
  next: readonly HistoryArtist[] | undefined,
) {
  return (
    previous === next ||
    (!!previous &&
      !!next &&
      previous.length === next.length &&
      previous.every(
        (artist, index) =>
          artist.reference === next[index]?.reference && artist.name === next[index]?.name,
      ))
  );
}
const optionalName = (value: unknown): value is string | null | undefined =>
  value == null || typeof value === "string";
function historyTracks(
  data: unknown,
  visits: readonly HistoryRow[],
  valid: (value: unknown, kind: string) => value is string,
) {
  if (data === undefined) return;
  const invalid = () => new Error(t("Historique Aède invalide."));
  if (!Array.isArray(data) || data.length > visits.length) throw invalid();
  const expected = new Set(visits.map((visit) => visit.track));
  const tracks = new Map<string, HistoryTrack>();
  for (const row of data) {
    if (
      !row ||
      !valid(row.track, "track") ||
      !expected.delete(row.track) ||
      typeof row.title !== "string" ||
      !optionalName(row.artist) ||
      (row.artists !== undefined &&
        (!Array.isArray(row.artists) ||
          row.artists.some(
            (artist: HistoryArtist | null) =>
              !artist || !valid(artist.reference, "artist") || typeof artist.name !== "string",
          ))) ||
      !optionalName(row.album) ||
      !(row.release === null || valid(row.release, "release"))
    )
      throw invalid();
    tracks.set(row.track, {
      title: row.title,
      release: row.release,
      artist: row.artist,
      artists: row.artists,
      album: row.album,
    });
  }
  return tracks;
}

type Request = (
  path: string,
  query: Record<string, string>,
  owner: AccountSession,
  source?: SourceId,
) => Promise<unknown>;
/** Reads resolve to data or an explicit error; rejected resources never break shell navigation. */
export function createPersonalReads(
  section: Accessor<Section>,
  session: Accessor<AccountSession | undefined>,
  offset: Accessor<number>,
  request: Request,
  options?: {
    source: Accessor<SourceId>;
    scope?: Accessor<string>;
    enabled?: Accessor<boolean>;
    historySize?: Accessor<number>;
    collectionKind?: Accessor<CollectionKindFilter>;
  },
) {
  const scope = createMemo(() => {
    if (options?.enabled?.() === false) return false;
    const path = (
      {
        collections: "/api/me/v1/collections",
        history: "/api/me/v1/history",
        playlists: "/api/me/v1/m3u",
      } as Partial<Record<Section, string>>
    )[section()];
    const account = session();
    return account && path
      ? {
          path,
          account,
          offset: offset(),
          source: options?.source(),
          policy: options?.scope?.(),
          collectionKind: path.endsWith("/collections")
            ? (options?.collectionKind?.() ?? "all")
            : "all",
          limit: path.endsWith("/history") ? (options?.historySize?.() ?? 50) : 50,
        }
      : false;
  });
  type Scope = Exclude<ReturnType<typeof scope>, false>;
  const [page, setPage] = createSignal<{ scope: Scope; data?: Page; error?: string }>();
  const [resolved, setResolved] = createSignal<{ scope: Scope; rows: HistoryRow[] }>();
  const [pending, setPending] = createSignal(false);
  let serial = 0,
    disposed = false;
  const same = (a: Scope | undefined, b: Scope | false) => !!a && a === b;
  const currentPage = () => (!disposed && same(page()?.scope, scope()) ? page() : undefined);
  async function refetch() {
    const input = scope();
    if (!input || disposed || pending()) return;
    const ticket = ++serial;
    const current = () => !disposed && ticket === serial && same(input, scope());
    setPending(true);
    try {
      const source = input.source;
      const query = { offset: String(input.offset), limit: String(input.limit) };
      const read = (parameters: Record<string, string>) =>
        request(input.path, parameters, input.account, source);
      const value = (await (input.collectionKind !== "all" && source
        ? readCollectionKindPage(
            input.collectionKind,
            query,
            read,
            async () =>
              (await sourceCapabilities(source, input.account)).includes(
                "collection_kind_filter_v1",
              ),
            current,
          )
        : read(query))) as Page;
      if (!current()) return;
      if (
        !value ||
        !Array.isArray(value.items) ||
        value.items.length > input.limit ||
        !Number.isSafeInteger(value.total) ||
        value.items.length !== Math.min(input.limit, Math.max(0, value.total - input.offset)) ||
        (value.offset !== undefined && value.offset !== input.offset) ||
        (value.limit !== undefined && value.limit !== input.limit)
      )
        throw new Error(t("Page Aède invalide."));
      if (input.path.endsWith("/history")) {
        const valid = (value: unknown, kind: string): value is string =>
          typeof value === "string" &&
          value.startsWith(`${kind}:`) &&
          value.length > kind.length + 1 &&
          value.length <= 16420 &&
          (input.source === undefined || referenceSource(value) === input.source);
        for (const row of value.items) {
          const item = row as HistoryRow;
          const podcast = item?.podcast;
          const video = item?.video;
          const validVideo =
            video &&
            !item.radio &&
            !podcast &&
            item.track === undefined &&
            typeof video.name === "string" &&
            video.name.length > 0 &&
            video.name.length <= 512 &&
            [video.artist, video.album].every(
              (label) =>
                label === undefined ||
                (typeof label === "string" && !!label.trim() && label.length <= 512),
            ) &&
            typeof video.visit === "string" &&
            video.visit.length > 0 &&
            video.visit.length <= 128;
          const validPodcast =
            podcast &&
            !item.radio &&
            item.track === undefined &&
            typeof podcast.feed === "string" &&
            typeof podcast.name === "string" &&
            Array.isArray(podcast.episodes) &&
            podcast.episodes.length <= 500 &&
            podcast.episodes.every((label) => typeof label === "string");
          if (
            !item ||
            !(video
              ? validVideo
              : podcast
                ? validPodcast
                : item.radio
                  ? item.track === undefined &&
                    typeof item.radio.station === "string" &&
                    typeof item.radio.visit === "string" &&
                    typeof item.radio.name === "string" &&
                    Array.isArray(item.radio.broadcasts) &&
                    item.radio.broadcasts.length <= 32 &&
                    item.radio.broadcasts.every((label) => typeof label === "string")
                  : valid(item.track, "track")) ||
            !Number.isSafeInteger(item.at) ||
            item.at < 0 ||
            !(
              item.ms_played === null ||
              (Number.isSafeInteger(item.ms_played) && item.ms_played >= 0)
            ) ||
            !(
              item.position_ms === undefined ||
              item.position_ms === null ||
              (Number.isSafeInteger(item.position_ms) &&
                item.position_ms >= 0 &&
                item.position_ms <= 31_536_000_000)
            ) ||
            !(item.completed === null || typeof item.completed === "boolean")
          )
            throw new Error(t("Historique Aède invalide."));
        }
        const visits = value.items as HistoryRow[];
        const projected = historyTracks(value.tracks, visits, valid);
        const old = same(resolved()?.scope, input) ? (resolved()?.rows ?? []) : [];
        // Equal visits remain distinct rows even when recorded in the same second.
        const available = new Set(old);
        const names = new Map<string, HistoryTrack>(
          projected ?? old.filter((row) => !row.error).map((row) => [row.track, row]),
        );
        const rows: HistoryRow[] = [];
        for (const item of visits) {
          if (!current()) return;
          const external = item.radio ?? item.podcast ?? item.video;
          if (external) {
            const previous = old.find(
              (row) =>
                row.at === item.at &&
                row.ms_played === item.ms_played &&
                JSON.stringify(row.radio ?? row.podcast ?? row.video) === JSON.stringify(external),
            );
            rows.push(
              previous ?? {
                ...item,
                track: "",
                title: external.name,
                ...(item.video && { artist: item.video.artist, album: item.video.album }),
                release: null,
              },
            );
            continue;
          }
          let track = names.get(item.track);
          if (!track && !projected) {
            try {
              const detail = (await request(
                "/api/v1/track",
                { ref: item.track },
                input.account,
                input.source,
              )) as HistoryTrack;
              if (!current()) return;
              if (
                !detail ||
                typeof detail.title !== "string" ||
                !(detail.release === null || valid(detail.release, "release"))
              )
                throw new Error(t("Piste Aède invalide."));
              track = { title: detail.title, release: detail.release };
            } catch (error) {
              track = { title: t("Piste indisponible"), release: null, error: String(error) };
            }
            names.set(item.track, track);
          }
          const details = track ?? {
            title: t("Piste indisponible"),
            release: null,
            error: t("Piste indisponible"),
          };
          const previous = old.find(
            (row) =>
              available.has(row) &&
              row.track === item.track &&
              row.at === item.at &&
              row.ms_played === item.ms_played &&
              row.completed === item.completed &&
              row.position_ms === item.position_ms &&
              row.title === details.title &&
              row.release === details.release &&
              row.artist === details.artist &&
              sameHistoryArtists(row.artists, details.artists) &&
              row.album === details.album &&
              row.error === details.error,
          );
          if (previous) available.delete(previous);
          rows.push(previous ?? { ...item, ...details });
        }
        if (!current()) return;
        // Preserve row identities and the DOM, even when the newest visit is inserted.
        if (rows.length !== old.length || rows.some((row, i) => row !== old[i]))
          setResolved({ scope: input, rows });
        else if (!same(resolved()?.scope, input)) setResolved({ scope: input, rows });
      }
      if (JSON.stringify(currentPage()?.data) !== JSON.stringify(value) || currentPage()?.error)
        setPage({ scope: input, data: value });
    } catch (error) {
      if (current())
        setPage({
          scope: input,
          ...(currentPage()?.data ? { data: currentPage()!.data! } : {}),
          error: error instanceof Error ? error.message : String(error),
        });
    } finally {
      if (current()) setPending(false);
    }
  }
  createEffect(() => {
    const active = scope();
    serial++;
    setPending(false);
    if (!active) return;
    if (active.path !== "/api/me/v1/history") {
      untrack(() => void refetch());
      return;
    }
    const host = typeof document === "undefined" ? undefined : document;
    let timer: ReturnType<typeof setInterval> | undefined;
    const update = () => {
      clearInterval(timer);
      if (host?.hidden) return;
      untrack(() => void refetch());
      timer = setInterval(() => {
        void refetch();
      }, 2000);
    };
    update();
    host?.addEventListener("visibilitychange", update);
    onCleanup(() => {
      clearInterval(timer);
      host?.removeEventListener("visibilitychange", update);
    });
  });
  onCleanup(() => {
    disposed = true;
    serial++;
  });

  retryAedeReadOnRecovery(() => currentPage()?.error, refetch);
  function refetchAfterWrite() {
    serial++;
    setPending(false);
    return refetch();
  }
  if (typeof window !== "undefined") {
    const refreshAfterCreation = (event: Event) => {
      const creation = (event as CustomEvent<CollectionCreationScope>).detail;
      const active = scope();
      if (
        creation &&
        active &&
        active.path === "/api/me/v1/collections" &&
        creation.source === active.source &&
        creation.server === active.account.server &&
        creation.accountId === active.account.account.id
      )
        void refetchAfterWrite();
    };
    window.addEventListener(collectionChangedEvent, refreshAfterCreation);
    onCleanup(() => window.removeEventListener(collectionChangedEvent, refreshAfterCreation));
  }
  return {
    page: currentPage,
    recoveryOffset() {
      const answer = currentPage();
      if (!answer?.data || answer.scope.offset === 0 || answer.scope.offset < answer.data.total)
        return;
      const size = answer.scope.limit;
      return Math.floor(Math.max(0, answer.data.total - 1) / size) * size;
    },
    history: () =>
      !disposed && section() === "history" && same(resolved()?.scope, scope())
        ? resolved()!.rows
        : [],
    loading: () => !!scope() && pending() && !currentPage()?.data,
    refetch,
    refetchAfterWrite,
    refetchAfterHistoryReset() {
      const active = scope();
      if (!active || active.path !== "/api/me/v1/history") return;
      setPage(undefined);
      setResolved(undefined);
      return refetchAfterWrite();
    },
  };
}

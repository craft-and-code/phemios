import { createEffect, createMemo, createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
import { readPodcastState, updatePodcastState } from "../platform/desktop";
import type { AccountSession } from "../library/server";
import type { SourceId } from "../library/sources";
import { parsePodcastResume, type PodcastResume } from "./resume";
import { podcastUrl, validatedPodcast, type Podcast } from "./feed";
export interface PodcastAccountState {
  feeds: Podcast[];
  episodes: { feed: string; id: string }[];
  positions?: PodcastResume[];
}
/** Shared admission for native projections and explicit portable backup records. */
export function parsePodcastAccountState(raw: unknown): PodcastAccountState {
  const value = raw as PodcastAccountState;
  if (
    !value ||
    !Array.isArray(value.feeds) ||
    value.feeds.length > 100 ||
    !Array.isArray(value.episodes) ||
    value.episodes.length > 4096
  )
    throw new Error(t("Abonnements podcasts illisibles."));
  const feeds = value.feeds.map(validatedPodcast);
  const episodes = value.episodes.map((row) => {
    if (
      !row ||
      typeof row.feed !== "string" ||
      typeof row.id !== "string" ||
      !row.id.trim() ||
      row.id.length > 4096
    )
      throw new Error(t("Épisodes écoutés illisibles."));
    return { feed: podcastUrl(row.feed), id: row.id };
  });
  if (
    new Set(feeds.map((row) => row.url)).size !== feeds.length ||
    new Set(episodes.map((row) => JSON.stringify([row.feed, row.id]))).size !== episodes.length ||
    [feeds, episodes].some(
      (rows) => new TextEncoder().encode(JSON.stringify(rows)).byteLength > 4 * 1024 * 1024,
    )
  )
    throw new Error(t("Abonnements podcasts illisibles."));
  let positions: PodcastResume[] | undefined;
  if (value.positions !== undefined) {
    if (!Array.isArray(value.positions) || value.positions.length > 128)
      throw Error(t("Positions podcasts illisibles."));
    positions = value.positions.map(parsePodcastResume);
    if (
      new Set(
        positions.map((row) => JSON.stringify([row.podcast.url, row.podcast.episodes[0]!.id])),
      ).size !== positions.length
    )
      throw Error(t("Positions podcasts dupliquées."));
  }
  return { feeds, episodes, ...(positions ? { positions } : {}) };
}
/** No legacy device store is read; scopes admit exact sessions and serialize narrow native mutations. */
export function createAccountPodcasts(
  session: () => AccountSession | undefined,
  source: () => SourceId,
) {
  const scope = createMemo(() => {
    const owner = session();
    // Serialization belongs to this exact login/source, not to a retired request's lifetime.
    return owner
      ? {
          owner,
          source: source(),
          tail: Promise.resolve<unknown>(undefined),
          positions: new Map<string, PodcastResume>(),
        }
      : undefined;
  });
  type Scope = NonNullable<ReturnType<typeof scope>>;
  const [revision, setRevision] = createSignal(0);
  let loadEpoch = 0;
  const [row, setRow] = createSignal<{ scope: Scope; data: PodcastAccountState }>();
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const [pending, setPending] = createSignal(false);
  let alive = true;
  const current = (held: Scope | undefined) => alive && !!held && scope() === held;
  const admitted = () => (current(row()?.scope) ? row()?.data : undefined);
  createEffect(() => {
    revision();
    const held = scope(),
      epoch = ++loadEpoch;
    const admittedRead = () => current(held) && epoch === loadEpoch;
    setError("");
    setLoading(!!held);
    setPending(false);
    if (!held) return;
    void readPodcastState(held.source, held.owner)
      .then((raw) => {
        if (admittedRead()) setRow({ scope: held!, data: parsePodcastAccountState(raw) });
      })
      .catch((failure) => {
        if (admittedRead()) setError(String(failure));
      })
      .finally(() => {
        if (admittedRead()) setLoading(false);
      });
  });
  onCleanup(() => {
    alive = false;
  });
  function capture() {
    const held = scope(),
      active = () => current(held);
    async function update(
      action: "save" | "remove" | "mark" | "unmark" | "cover" | "position",
      payload: unknown,
      admit: () => boolean = () => true,
    ) {
      if (
        !held ||
        !active() ||
        !admit() ||
        loading() ||
        !admitted() ||
        !["user", "admin"].includes(held.owner.account.role)
      )
        return false;
      const work = held.tail.then(async () => {
        if (!active() || !admit()) return false;
        const epoch = loadEpoch;
        const ownsWrite = () => active() && epoch === loadEpoch;
        const admittedWrite = () => ownsWrite() && admit();
        if (action !== "position") setPending(true);
        setError("");
        try {
          const raw = await updatePodcastState(action, payload, held.source, held.owner);
          if (!admittedWrite()) return false;
          setRow({ scope: held, data: parsePodcastAccountState(raw) });
          return true;
        } catch (failure) {
          if (admittedWrite()) setError(String(failure));
          return false;
        } finally {
          if (ownsWrite() && action !== "position") setPending(false);
        }
      });
      held.tail = work;
      return work;
    }
    return {
      current: active,
      read: (feed: string, id: string) =>
        active()
          ? (held?.positions.get(JSON.stringify([feed, id])) ??
            admitted()?.positions?.find(
              (row) => row.podcast.url === feed && row.podcast.episodes[0]?.id === id,
            ))
          : undefined,
      write: (raw: PodcastResume) => {
        const value = parsePodcastResume(raw);
        if (!active() || !held) return Promise.resolve(false);
        const key = JSON.stringify([value.podcast.url, value.podcast.episodes[0]!.id]);
        held.positions.delete(key);
        held.positions.set(key, value);
        if (held.positions.size > 128) held.positions.delete(held.positions.keys().next().value!);
        return update("position", value);
      },
      save: (feed: Podcast, current?: () => boolean) =>
        update("save", validatedPodcast(feed), current),
      cover: (url: string, image: string, admit?: () => boolean) =>
        update("cover", { url: podcastUrl(url), image: podcastUrl(image) }, admit),
      remove: (url: string) => update("remove", podcastUrl(url)),
      mark: (feed: string, id: string) => update("mark", { feed: podcastUrl(feed), id }),
      unmark: (feed: string, id: string) => update("unmark", { feed: podcastUrl(feed), id }),
    };
  }
  return {
    /** Explicit restoration reload; stale reads/mutation replies cannot replace the new snapshot. */
    reload: () => setRevision((value) => value + 1),
    feeds: () => admitted()?.feeds ?? [],
    /** Recent episode snapshots also include unsubscribed previews. */
    positions: () => {
      const saved = admitted()?.positions ?? [];
      const live = scope()?.positions;
      return live?.size ? [...saved, ...live.values()] : saved;
    },
    has: (feed: string, id: string) =>
      admitted()?.episodes.some((row) => row.feed === feed && row.id === id) ?? false,
    error,
    loading,
    pending,
    capture,
    ready: () => !!admitted(),
    writable: () =>
      !!admitted() && !loading() && ["user", "admin"].includes(scope()?.owner.account.role ?? ""),
    save: (feed: Podcast) => capture().save(feed),
    remove: (url: string) => capture().remove(url),
    mark: (feed: string, id: string) => capture().mark(feed, id),
    unmark: (feed: string, id: string) => capture().unmark(feed, id),
  };
}

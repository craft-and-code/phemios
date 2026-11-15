import { batch, createEffect, createSignal, on, onCleanup, type Accessor } from "solid-js";
import { podcastUrl } from "./feed";
import { locale, t } from "../i18n";
export interface PodcastShow {
  id: string;
  title: string;
  author: string;
  url: string;
  artwork: string | null;
}
export interface PodcastDirectory {
  country: string;
  term: string;
  items: PodcastShow[];
  skipped: number;
}
/** Directory cards are public discovery metadata, never subscriptions or playable media. */
export function parsePodcastDirectory(value: unknown): PodcastDirectory {
  const data = value as PodcastDirectory;
  if (
    !data ||
    !/^[a-z]{2}$/.test(data.country) ||
    typeof data.term !== "string" ||
    data.term.length > 120 ||
    !Array.isArray(data.items) ||
    data.items.length > 200 ||
    !Number.isSafeInteger(data.skipped) ||
    data.skipped < 0
  )
    throw Error(t("Catalogue podcasts invalide."));
  const seen = new Set<string>();
  for (const item of data.items) {
    if (
      !item ||
      typeof item.id !== "string" ||
      !/^[1-9]\d{0,19}$/.test(item.id) ||
      seen.has(item.id) ||
      typeof item.title !== "string" ||
      !item.title.trim() ||
      item.title.length > 512 ||
      typeof item.author !== "string" ||
      item.author.length > 512
    )
      throw Error(t("Catalogue podcasts invalide."));
    const url = new URL(podcastUrl(item.url));
    if (
      url.protocol !== "https:" ||
      url.hostname !== "podcasts.apple.com" ||
      !url.pathname.endsWith(`/id${item.id}`)
    )
      throw Error(t("Catalogue podcasts invalide."));
    if (item.artwork !== null && !podcastUrl(item.artwork).startsWith("https://"))
      throw Error(t("Catalogue podcasts invalide."));
    seen.add(item.id);
  }
  return data;
}
/** Explicit searches retire with their view/account; navigation itself never requests a directory. */
export function createPodcastDirectory(
  owner: Accessor<unknown>,
  read: (country: string, term: string, refresh: boolean) => Promise<unknown>,
) {
  const [data, setData] = createSignal<PodcastDirectory>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [country, setCountry] = createSignal(locale() === "fr" ? "fr" : "gb"),
    [term, setTerm] = createSignal(""),
    [discover, setDiscover] = createSignal(false),
    [lastRequest, setLastRequest] = createSignal<{ country: string; term: string }>();
  let tabChosen = false;
  let revision = 0,
    alive = true;
  // The native directory uses a single feed gate. Retiring a view doesn't stop its IPC.
  let pending:
    | { owner: unknown; country: string; term: string; refresh: boolean; result: Promise<unknown> }
    | undefined;
  function cancel() {
    revision++;
    setBusy(false);
  }
  createEffect(
    on(
      owner,
      () => {
        cancel();
        setData(undefined);
        setError("");
        setCountry(locale() === "fr" ? "fr" : "gb");
        setTerm("");
        setDiscover(false);
        setLastRequest(undefined);
        tabChosen = false;
      },
      { defer: true },
    ),
  );
  onCleanup(() => {
    alive = false;
    cancel();
  });
  async function acquire(
    held: unknown,
    country: string,
    term: string,
    refresh: boolean,
    current: () => boolean,
  ) {
    const active = pending;
    if (active) {
      if (
        active.owner === held &&
        active.country === country &&
        active.term === term &&
        (!refresh || active.refresh)
      )
        return active.result;

      await active.result.catch(() => undefined);
      if (!current()) return;
    }
    const result = read(country, term, refresh).finally(() => {
      if (pending?.result === result) pending = undefined;
    });
    pending = { owner: held, country, term, refresh, result };
    return result;
  }
  async function load(country: string, term: string, refresh: boolean, fillDraft: boolean) {
    if (!alive || busy()) return;
    const ticket = ++revision,
      held = owner();
    const current = () => alive && revision === ticket && owner() === held;
    batch(() => {
      setBusy(true);
      setLastRequest({ country, term });
      setCountry(country);
      if (fillDraft) setTerm(term);
      setError("");
      const prior = data();
      if (prior?.country !== country || prior?.term !== term) setData(undefined);
    });
    try {
      const raw = await acquire(held, country, term, refresh, current);
      if (!current()) return;
      const result = parsePodcastDirectory(raw);
      if (result.country !== country || result.term !== term)
        throw Error(t("Catalogue podcasts invalide."));
      setData(result);
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  return {
    data,
    busy,
    error,
    load: (country: string, term: string, refresh = false) =>
      load(country.toLowerCase(), term.trim(), refresh, true),
    /** Returning to Discover resumes an interrupted search but keeps ready results or an explicit failure. */
    resume() {
      if (busy() || data() || error()) return;
      const prior = lastRequest();
      return prior
        ? load(prior.country, prior.term, false, false)
        : load(country().toLowerCase(), term().trim(), false, true);
    },
    reload() {
      const prior = lastRequest();
      if (prior) return load(prior.country, prior.term, true, false);
    },
    cancel,
    country,
    setCountry,
    term,
    setTerm,
    discover,
    setDiscover(value: boolean) {
      tabChosen = true;
      setDiscover(value);
    },
    setDefaultDiscover(value: boolean) {
      if (!tabChosen) setDiscover(value);
    },
    initialized: () => !!lastRequest(),
  };
}

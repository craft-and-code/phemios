import { createEffect, createSignal, on, onCleanup, type Accessor } from "solid-js";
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
    [initialized, setInitialized] = createSignal(false);
  let revision = 0,
    alive = true;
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
        setInitialized(false);
      },
      { defer: true },
    ),
  );
  onCleanup(() => {
    alive = false;
    cancel();
  });
  async function load(country: string, term: string, refresh = false) {
    if (!alive || busy()) return;
    const ticket = ++revision,
      held = owner();
    const current = () => alive && revision === ticket && owner() === held;
    setBusy(true);
    setInitialized(true);
    setCountry(country.toLowerCase());
    setTerm(term.trim());
    setError("");
    const prior = data();
    if (prior?.country !== country.toLowerCase() || prior?.term !== term.trim()) setData(undefined);
    try {
      const result = parsePodcastDirectory(await read(country, term.trim(), refresh));
      if (current()) setData(result);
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
    load,
    cancel,
    country,
    setCountry,
    term,
    setTerm,
    discover,
    setDiscover,
    initialized,
  };
}

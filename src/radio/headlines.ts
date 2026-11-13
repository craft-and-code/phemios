import { locale, type Language } from "../i18n";

const regionNames = {
  fr: new Intl.DisplayNames(["fr"], { type: "region", fallback: "none" }),
  en: new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }),
};
const ttl = 15 * 60 * 1000;
const cache = new Map<string, { expires: number; titles: string[] }>();
let pending: Promise<unknown> = Promise.resolve();

/** Select the regional language, keeping French editions in bilingual regions when appropriate. */
export function headlineLanguage(country: string, language = locale()): string {
  if (country === "CA") return language;
  if (country === "MA" || (language === "fr" && ["BE", "CH"].includes(country))) return "fr";
  if (["HK", "TW"].includes(country)) return "zh-Hant";
  if (country === "CN") return "zh-Hans";
  return new Intl.Locale(`und-${country}`).maximize().language;
}

const child = (parent: Element, name: string) =>
  Array.from(parent.children).find((node) => node.localName === name);
const plain = (value: string) =>
  value
    .replace(/\p{Cc}/gu, " ")
    .replace(/\s+/g, " ")
    .trim();

function countrySearch(country: string, language: Language): string | undefined {
  const name = regionNames[language].of(country);
  if (!name || country === "ZZ") return;
  // Georgia and Jamaica otherwise frequently match places in the United States.
  if (country === "GE")
    return language === "fr"
      ? '("Tbilissi" OR "gouvernement géorgien" OR "République de Géorgie") when:7d'
      : '("Tbilisi" OR "Georgian government" OR "Republic of Georgia") when:7d';
  if (country === "JM" && language === "en")
    return '"Jamaica" -"Jamaica, Queens" -"Jamaica Plain" when:7d';
  return `"${name}" when:7d`;
}

/** Read only the first three distinct attributed titles from the requested edition or search. */
export function parseRadioHeadlines(xml: string, country: string, query?: string): string[] {
  if (!xml || /<!DOCTYPE|<!ENTITY/i.test(xml)) return [];
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const channel = child(doc.documentElement, "channel");
  if (
    doc.documentElement.localName !== "rss" ||
    !channel ||
    doc.getElementsByTagName("parsererror").length
  )
    return [];
  const link = child(channel, "link")?.textContent?.trim() ?? "";
  const url = URL.canParse(link) ? new URL(link) : undefined;
  // Google silently substitutes a different edition for some country/language combinations.
  if (
    url?.origin !== "https://news.google.com" ||
    url.searchParams.get("gl") !== country ||
    url.searchParams.get("ceid")?.split(":")[0] !== country ||
    url.pathname !== (query === undefined ? "/" : "/search") ||
    url.searchParams.get("q") !== (query ?? null)
  )
    return [];

  const titles: string[] = [],
    seen = new Set<string>();
  for (const item of channel.children) {
    if (item.localName !== "item") continue;
    const source = plain(child(item, "source")?.textContent ?? "");
    let title = plain(child(item, "title")?.textContent ?? "");
    if (source && title.endsWith(` - ${source}`)) title = title.slice(0, -source.length - 3);
    const key = title.toLowerCase();
    if (!title || !source || seen.has(key)) continue;
    seen.add(key);
    titles.push(`${title.slice(0, 240)} — ${source.slice(0, 80)}`);
    if (titles.length === 3) break;
  }
  return titles;
}

/** Prefer the local edition, then search recent coverage of the selected country. */
export function fetchRadioHeadlines(
  country: string,
  language: string,
  signal: AbortSignal,
  read: (country: string, language: string, query?: string) => Promise<string>,
  interfaceLanguage = locale(),
) {
  // Native IPC cannot abort an in-flight read. Skip retired queued editions before dispatch.
  const next = pending.then(async () => {
    const key = `${country}:${language}:${interfaceLanguage}`,
      held = cache.get(key);
    signal.throwIfAborted();
    if (held && Date.now() < held.expires) return held.titles;
    const feeds: [region: string, language: string, query?: string][] = [[country, language]];
    const searchLanguages: Language[] = interfaceLanguage === "fr" ? ["fr", "en"] : ["en"];
    for (const searchLanguage of searchLanguages) {
      const query = countrySearch(country, searchLanguage);
      if (query) feeds.push([searchLanguage === "fr" ? "FR" : "US", searchLanguage, query]);
    }
    let titles: string[] = [];
    let failure: unknown;
    for (const [region, feedLanguage, query] of feeds) {
      signal.throwIfAborted();
      try {
        const xml =
          query === undefined
            ? await read(region, feedLanguage)
            : await read(region, feedLanguage, query);
        signal.throwIfAborted();
        titles = parseRadioHeadlines(xml, region, query);
        if (titles.length) break;
      } catch (error) {
        signal.throwIfAborted();
        failure ??= error;
      }
    }
    if (!titles.length && failure !== undefined) throw failure;
    cache.delete(key);
    if (titles.length) {
      cache.set(key, { expires: Date.now() + ttl, titles });
      if (cache.size > 16) cache.delete(cache.keys().next().value!);
    }
    return titles;
  });
  pending = next.catch(() => undefined);
  return next;
}

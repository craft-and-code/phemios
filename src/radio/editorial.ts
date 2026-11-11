import { batch, createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import {
  wikipediaArticle,
  wikipediaBlocks,
  wikipediaSearch,
  type WikipediaArticle,
  type WikipediaHit,
} from "../encyclopedia/wikipedia";
import { normalizeName } from "../library/filtering";
import { t, type Language } from "../i18n";
export interface RadioEditorialScope {
  uuid: string;
  name: string;
  language: Language;
  country?: string | undefined;
  countryCode?: string | undefined;
}
export interface EditorialServices {
  search: (language: Language, query: string) => Promise<unknown>;
  article: (language: Language, title: string) => Promise<unknown>;
  cached: (language: Language, title: string) => Promise<unknown | null>;
}
/** Public choices retain only an attributed title; full text stays in the existing native biography cache. */
export function createRadioEditorial(
  input: () => RadioEditorialScope,
  services: EditorialServices,
  titles: Map<string, string>,
  automatic = false,
) {
  const scope = createMemo(input, undefined, {
    equals: (a, b) =>
      a.uuid === b.uuid &&
      a.name === b.name &&
      a.language === b.language &&
      a.country === b.country &&
      a.countryCode === b.countryCode,
  });
  const [query, setQuery] = createSignal(""),
    [article, setArticle] = createSignal<WikipediaArticle>(),
    [hits, setHits] = createSignal<WikipediaHit[]>([]),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [searched, setSearched] = createSignal(false),
    [selectionMissingText, setSelectionMissingText] = createSignal(false);
  let revision = 0,
    disposed = false;
  const key = (s: RadioEditorialScope) => `${s.language}|${s.uuid}`;
  const current = (ticket: number, held: RadioEditorialScope) =>
    !disposed && ticket === revision && key(scope()) === key(held);
  const fail = (failure: unknown) =>
    setError(failure instanceof Error ? failure.message : String(failure));
  createEffect(
    on(scope, (held) => {
      const ticket = ++revision;
      batch(() => {
        setSearched(false);
        setSelectionMissingText(false);
        setQuery(`${held.name} radio`.slice(0, 200));
        setArticle(undefined);
        setHits([]);
        setBusy(false);
        setError("");
      });
      const title = titles.get(key(held));
      if (automatic) {
        void loadAutomatic(held, ticket, title);
        return;
      }
      if (title)
        void services
          .cached(held.language, title)
          .then((value) => {
            if (current(ticket, held) && value !== null) setArticle(wikipediaArticle(value));
          })
          .catch((failure) => {
            if (current(ticket, held)) fail(failure);
          });
    }),
  );
  onCleanup(() => {
    disposed = true;
    revision++;
  });
  function publish(value: unknown, held: RadioEditorialScope) {
    const chosen = wikipediaArticle(value);
    if (chosen.language !== held.language) throw Error(t("Réponse Wikipédia invalide."));
    if (!wikipediaBlocks(chosen.text).some((block) => !block.heading)) {
      setSelectionMissingText(true);
      return;
    }
    setSelectionMissingText(false);
    titles.delete(key(held));
    titles.set(key(held), chosen.title);
    if (titles.size > 50) titles.delete(titles.keys().next().value!);
    setArticle(chosen);
    return chosen;
  }
  async function loadAutomatic(held: RadioEditorialScope, ticket: number, known?: string) {
    setBusy(true);
    try {
      if (known) {
        const cached = await services.cached(held.language, known);
        if (!current(ticket, held)) return;
        if (cached !== null) {
          publish(cached, held);
          return;
        }
      }
      let title = known;
      if (!title) {
        const hits = wikipediaSearch(
          await services.search(held.language, `${held.name} radio`),
          held.language,
        );
        if (!current(ticket, held)) return;
        const name = (value: string) =>
          normalizeName(
            value
              .replace(
                /\s*[[(](?:[^)\]]*(?:kbps|kbit|mp3|aac|flac|stream|128k|192k|320k))[^)\]]*[)\]]/gi,
                "",
              )
              .replace(/\s*\((?:radio|radio station|station de radio)\)\s*$/i, ""),
          );
        const countries = [held.country ?? ""];
        if (/^[A-Z]{2}$/.test(held.countryCode ?? "")) {
          countries.push(
            new Intl.DisplayNames([held.language, "en"], { type: "region" }).of(
              held.countryCode!,
            ) ?? "",
          );
        }
        const ranked = hits.map((hit) => {
          const qualified = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(hit.title);
          const countryMatch =
            qualified &&
            countries.some(
              (country) => country && normalizeName(country) === normalizeName(qualified[2]!),
            );
          return {
            hit,
            rank:
              countryMatch && name(qualified[1]!) === name(held.name)
                ? 2
                : name(hit.title) === name(held.name)
                  ? 1
                  : 0,
          };
        });
        const rank = Math.max(0, ...ranked.map((row) => row.rank));
        const exact = ranked.filter((row) => rank > 0 && row.rank === rank).map((row) => row.hit);
        if (exact.length !== 1) return;
        title = exact[0]!.title;
      }
      const value = await services.article(held.language, title);
      if (current(ticket, held)) publish(value, held);
    } catch (failure) {
      if (current(ticket, held)) fail(failure);
    } finally {
      if (current(ticket, held)) setBusy(false);
    }
  }
  async function search() {
    if (busy() || !query().trim()) return;
    const held = scope(),
      ticket = ++revision;
    batch(() => {
      setBusy(true);
      setError("");
      setSelectionMissingText(false);
      setHits([]);
    });
    try {
      const value = await services.search(held.language, query().trim());
      if (current(ticket, held)) {
        setHits(wikipediaSearch(value, held.language));
        setSearched(true);
      }
    } catch (failure) {
      if (current(ticket, held)) fail(failure);
    } finally {
      if (current(ticket, held)) setBusy(false);
    }
  }
  async function select(hit: WikipediaHit) {
    if (busy() || !hits().some((row) => row.pageId === hit.pageId && row.title === hit.title))
      return;
    const held = scope(),
      ticket = ++revision;
    batch(() => {
      setBusy(true);
      setError("");
    });
    try {
      const value = await services.article(held.language, hit.title);
      if (!current(ticket, held)) return;
      return batch(() => {
        const chosen = publish(value, held);
        if (chosen) {
          setHits([]);
          setSearched(false);
        }
        return chosen;
      });
    } catch (failure) {
      if (current(ticket, held)) fail(failure);
    } finally {
      if (current(ticket, held)) setBusy(false);
    }
  }
  return {
    query,
    setQuery,
    article,
    hits,
    busy,
    error,
    searched,
    selectionMissingText,
    search,
    select,
  };
}

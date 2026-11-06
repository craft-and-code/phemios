import { collectionSearchInput } from "./search-input";
import { createEffect, createSignal, on, onCleanup } from "solid-js";
import type { AccountSession } from "./server";
import { referenceSource, sourceLabel, type SourceId } from "./sources";
import { validCollectionId } from "../navigation/collection-menu";
import { t } from "../i18n";
const legacyKinds = ["artists", "albums", "tracks", "collections"] as const;
export const musicSearchKinds = ["works", "recordings", "release_groups"] as const;
export const globalKinds = [...legacyKinds, ...musicSearchKinds] as const;
export function isMusicSearchKind(kind: string) {
  return musicSearchKinds.some((category) => category === kind);
}
export type GlobalKind = (typeof globalKinds)[number];
export const searchKinds = [...globalKinds, "m3u", "radio", "podcasts"] as const;
export type SearchKind = (typeof searchKinds)[number];
export interface GlobalHit {
  title: string;
  detail: string;
  reference?: string;
  id?: string;
  release: string | null;
}
export interface GlobalPage {
  items: GlobalHit[];
  total: number;
  offset: number;
  limit: number;
}
export interface SourceSearch {
  source: SourceId;
  groups: Partial<Record<GlobalKind, GlobalPage>>;
  collectionExpressions?: CollectionExpressions;
}
export const collectionResultKinds = ["all", "albums", "artists", "tracks"] as const;
export type CollectionResultKind = (typeof collectionResultKinds)[number];
export type CollectionExpressions = Partial<Record<CollectionResultKind, string>>;

function parseCollectionExpressions(raw: unknown): CollectionExpressions {
  if (raw === undefined) return {};
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error(t("Réponse de recherche Aède invalide."));
  const expressions: CollectionExpressions = {};
  for (const [key, expression] of Object.entries(raw)) {
    const kind = collectionResultKinds.find((kind) => kind === key);
    if (!kind || typeof expression !== "string" || !expression.trim() || expression.length > 8192)
      throw Error(t("Réponse de recherche Aède invalide."));
    expressions[kind] = expression;
  }
  return expressions;
}
export interface GlobalReply {
  sources: SourceSearch[];
  errors: string[];
}
export interface SearchOwner {
  source: SourceId;
  session: AccountSession;
}
const text = (v: unknown, max = 16384): v is string =>
  typeof v === "string" && v.length <= max && !/\p{Cc}/u.test(v);
/** Admit complete, bounded pages while keeping catalogue and collection identities distinct. */
export function parseGlobalSearch(
  raw: unknown,
  query: string,
  kind: GlobalKind | "all",
  offset: number,
  limit: number,
  includeMusic = false,
): SourceSearch["groups"] {
  const r = raw as Record<string, unknown>;
  if (
    !r ||
    r.q !== query ||
    r.kind !== kind ||
    !Number.isSafeInteger(r.scanned_at) ||
    Number(r.scanned_at) < 0 ||
    !text(r.catalog_revision, 256) ||
    !r.groups ||
    typeof r.groups !== "object" ||
    Array.isArray(r.groups)
  )
    throw Error(t("Réponse de recherche Aède invalide."));
  const groups: SourceSearch["groups"] = {};
  const expected = kind === "all" ? (includeMusic ? globalKinds : legacyKinds) : [kind];
  if (Object.keys(r.groups).length !== expected.length)
    throw Error(t("Réponse de recherche Aède invalide."));
  for (const category of expected) {
    const page = (r.groups as Record<string, GlobalPage>)[category];
    if (
      !page ||
      page.offset !== offset ||
      page.limit !== limit ||
      !Number.isSafeInteger(page.total) ||
      page.total < 0 ||
      !Array.isArray(page.items) ||
      page.items.length !== Math.max(0, Math.min(limit, page.total - offset))
    )
      throw Error(t("Réponse de recherche Aède invalide."));
    const seen = new Set<string>();
    for (const item of page.items) {
      const prefix = {
        artists: "artist:",
        albums: "release:",
        tracks: "track:",
        collections: "",
        works: "work:",
        recordings: "recording:",
        release_groups: "release_group:",
      }[category];
      if (!item) throw Error(t("Réponse de recherche Aède invalide."));
      const identity = category === "collections" ? item.id : item.reference;
      if (
        typeof item.title !== "string" ||
        typeof item.detail !== "string" ||
        !(item.release === null || (text(item.release) && item.release.startsWith("release:"))) ||
        !text(identity) ||
        seen.has(identity) ||
        (category === "collections" ? !validCollectionId(identity) : !identity.startsWith(prefix))
      )
        throw Error(t("Réponse de recherche Aède invalide."));
      seen.add(identity);
    }
    groups[category] = page;
  }
  return groups;
}
/** Each origin can fail independently; replaced scopes never dispatch the subsequent private request. */
export async function searchEngines(
  input: {
    query: string;
    kind: GlobalKind | "all";
    offset: number;
    limit: number;
    owners: readonly SearchOwner[];
    offsets?: Partial<Record<SourceId, number>>;
  },
  request: (
    path: string,
    query: Record<string, string>,
    source: SourceId,
    owner: AccountSession,
  ) => Promise<unknown>,
  current: () => boolean,
  progress?: ((reply: GlobalReply) => void) | undefined,
): Promise<GlobalReply> {
  const completed = new Map<SourceId, SourceSearch | { error: string }>();
  const project = (): GlobalReply => {
    const rows = input.owners.flatMap((owner) => {
      const row = completed.get(owner.source);
      return row ? [row] : [];
    });
    return {
      sources: rows.filter((row): row is SourceSearch => "groups" in row),
      errors: rows.flatMap((row) => ("error" in row ? [row.error] : [])),
    };
  };
  await Promise.all(
    input.owners.map(async (owner) => {
      let result: SourceSearch | { error: string };
      try {
        const offset = input.offsets?.[owner.source] ?? input.offset;
        const status = (await request("/api/v1/status", {}, owner.source, owner.session)) as {
          capabilities?: unknown;
        };
        if (!current()) return;
        if (
          !Array.isArray(status?.capabilities) ||
          !status.capabilities.includes("global_search_v1")
        )
          throw Error(
            t(
              "Mettez à jour Aède puis synchronisez la bibliothèque pour utiliser la recherche globale.",
            ),
          );
        if (
          collectionSearchInput(input.query) &&
          !status.capabilities.includes("global_search_browse_v1")
        )
          throw Error(t("Mettez à jour Aède pour rechercher avec une règle de collection."));
        const extended = status.capabilities.includes("music_search_v1");
        if (!extended && isMusicSearchKind(input.kind))
          throw Error(
            t("Mettez à jour Aède pour rechercher des œuvres, enregistrements et éditions."),
          );
        const includeMusic = extended && input.kind === "all";
        const raw = await request(
          "/api/me/v1/global-search",
          {
            q: input.query,
            kind: input.kind,
            offset: String(offset),
            limit: String(input.limit),
            ...(includeMusic ? { music: "true" } : {}),
          },
          owner.source,
          owner.session,
        );
        const groups = parseGlobalSearch(
          raw,
          input.query,
          input.kind,
          offset,
          input.limit,
          includeMusic,
        );
        for (const page of Object.values(groups))
          for (const item of page.items)
            if (
              (item.reference && referenceSource(item.reference) !== owner.source) ||
              (item.release && referenceSource(item.release) !== owner.source)
            )
              throw Error(t("Réponse de recherche Aède invalide."));
        const collectionExpressions = parseCollectionExpressions(
          (raw as { collection_expressions?: unknown }).collection_expressions,
        );
        result = {
          source: owner.source,
          groups,
          ...(Object.keys(collectionExpressions).length ? { collectionExpressions } : {}),
        };
      } catch (failure) {
        result = {
          error: `${sourceLabel(owner.source)} · ${failure instanceof Error ? failure.message : String(failure)}`,
        };
      }
      if (current()) {
        completed.set(owner.source, result);
        progress?.(project());
      }
    }),
  );
  return current() ? project() : { sources: [], errors: [] };
}
/** A bounded in-memory result cache is private to the current catalogue/account generation. */
export function createGlobalSearchCache<Value = GlobalReply>(scope: () => string) {
  const pages = new Map<string, { owner: string; value: Value }>();
  const [generation, setGeneration] = createSignal(0);
  createEffect(on(scope, () => pages.clear()));
  onCleanup(() => pages.clear());
  return {
    get: (key: string) => {
      const row = pages.get(key);
      return row?.owner === scope() ? row.value : undefined;
    },
    set: (key: string, value: Value) => {
      if (pages.size >= 16) pages.delete(pages.keys().next().value!);
      pages.set(key, { owner: scope(), value });
    },
    clear: () => pages.clear(),
    generation,
    invalidate() {
      pages.clear();
      setGeneration((value) => value + 1);
    },
  };
}

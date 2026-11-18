import { createMemo, type Accessor } from "solid-js";
import { useLibrary } from "./context";
import { referenceSource, type SourceId } from "./sources";
import type { AccountSession } from "./server";
import { biographyLinker, type BiographyCatalog, type BiographyPart } from "./biography-links";
import { createDiagnosticRead } from "./diagnostic-read";
import { sourceCapabilities } from "./album-visibility";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import { readingTypography } from "./biography-reading";
import type { WikipediaArticle } from "../encyclopedia/wikipedia";

type Artists = Parameters<typeof biographyLinker>[0];
type LinkedBiography = Required<BiographyCatalog> & { artists: Artists };
type BiographyMatches = LinkedBiography & { catalog_revision: string };
type ReadScope = {
  source: SourceId;
  owner: AccountSession;
  entity: string;
  prose: string;
  revision: string;
  scope: unknown;
  article: object | undefined;
};

// The retained article already lives in the navigation entry. Its links expire with it.
const articleMatches = new WeakMap<object, { scope: ReadScope; value: LinkedBiography }>();
function retainedMatches(held: ReadScope | false | undefined) {
  if (!held || !held.article) return;
  const known = articleMatches.get(held.article);
  if (
    known &&
    known.scope.owner === held.owner &&
    known.scope.source === held.source &&
    known.scope.entity === held.entity &&
    known.scope.revision === held.revision &&
    known.scope.scope === held.scope &&
    known.scope.prose === held.prose
  )
    return known.value;
}

function matches(raw: BiographyMatches, source: ReturnType<typeof referenceSource>) {
  const owns = (reference: unknown, kind: string) =>
    typeof reference === "string" &&
    reference.startsWith(kind + ":") &&
    referenceSource(reference) === source;
  if (
    !Array.isArray(raw?.artists) ||
    !Array.isArray(raw.albums) ||
    !Array.isArray(raw.tracks) ||
    !Array.isArray(raw.genres) ||
    !Array.isArray(raw.years) ||
    !raw.artists.every(
      (row) =>
        owns(row?.reference, "artist") &&
        typeof row.name === "string" &&
        typeof row.mentioned === "boolean",
    ) ||
    !raw.albums.every(
      (row) =>
        owns(row?.reference, "release") &&
        typeof row.title === "string" &&
        (row.artist == null || owns(row.artist, "artist")) &&
        (row.year == null || Number.isInteger(row.year)) &&
        Array.isArray(row.tags) &&
        row.tags.every((tag: unknown) => typeof tag === "string"),
    ) ||
    !raw.tracks.every(
      (row) =>
        owns(row?.reference, "track") &&
        typeof row.title === "string" &&
        (row.release == null || owns(row.release, "release")) &&
        (row.album_title == null || typeof row.album_title === "string") &&
        (row.track_no == null || Number.isInteger(row.track_no)),
    ) ||
    !raw.genres.every((name) => typeof name === "string") ||
    !raw.years.every((year) => Number.isInteger(year) && year >= 1000 && year <= 9999)
  )
    throw new Error(t("Réponse Aède invalide."));
  return raw;
}

/** Fit the native JSON envelope and keep whole names across chunk boundaries. */
export function biographyQueries(prose: string): string[] {
  const chunks: string[] = [];
  const budget = 16 * 1024,
    overlap = 1_000;
  const encoder = new TextEncoder();
  const size = (text: string) => encoder.encode(JSON.stringify({ text })).byteLength;
  for (let start = 0; start < prose.length;) {
    let end = Math.min(start + budget, prose.length);
    if (size(prose.slice(start, end)) > budget) {
      let low = start;
      while (low < end) {
        const middle = Math.ceil((low + end) / 2);
        if (size(prose.slice(start, middle)) <= budget) low = middle;
        else end = middle - 1;
      }
    }
    if (end < prose.length && /[\uDC00-\uDFFF]/u.test(prose.charAt(end))) end--;
    chunks.push(prose.slice(start, end));
    if (end === prose.length) break;
    start = end - overlap;
    if (/[\uDC00-\uDFFF]/u.test(prose.charAt(start))) start--;
  }
  return chunks;
}

/** One admitted lookup per biography or article, never a request per paragraph. */
export function createBiographyLinker(
  reference: Accessor<string | undefined>,
  supplied: Accessor<((text: string) => BiographyPart[]) | undefined> = () => undefined,
  text?: Accessor<string>,
  article?: Accessor<object>,
) {
  const library = useLibrary();
  const catalogueSource = (entity: string | undefined) =>
    entity ? referenceSource(entity) : library.source();
  const selection =
    text &&
    createMemo<ReadScope | false>(() => {
      const prose = text();
      if (supplied() || !prose.trim() || library.demo) return false;
      const entity = reference();
      const source = catalogueSource(entity);
      const owner = source === "local" ? library.localSession() : library.serverSession();
      const snapshot = library.publicSnapshot(source);
      return owner && snapshot?.catalogueOnDemand
        ? {
            source,
            owner,
            entity: entity ?? "",
            prose,
            revision: snapshot.catalogueOnDemand.revision,
            scope: library.parental.viewScope(),
            article: article?.(),
          }
        : false;
    });
  const lookup =
    selection &&
    createDiagnosticRead(selection, async (held, admission) => {
      const retained = retainedMatches(held);
      if (retained) return retained;
      if (!(await sourceCapabilities(held.source, held.owner)).includes("biography_links_v1"))
        return undefined;
      const artists = new Map<string, Artists[number]>(),
        albums = new Map<string, BiographyCatalog["albums"][number]>(),
        tracks = new Map<string, BiographyCatalog["tracks"][number]>(),
        genres = new Set<string>(),
        years = new Set<number>();
      for (const text of biographyQueries(held.prose)) {
        if (!admission.current()) return undefined;
        const rows = matches(
          await requestAede<BiographyMatches>(
            "/api/v1/presentation/biography-links",
            {},
            "POST",
            { text },
            held.source,
            held.owner,
          ),
          held.source,
        );
        if (rows.catalog_revision !== held.revision)
          throw new Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
        for (const row of rows.artists) {
          if (!artists.get(row.reference)?.mentioned) artists.set(row.reference, row);
        }
        for (const row of rows.albums) albums.set(row.reference, row);
        for (const row of rows.tracks) tracks.set(row.reference, row);
        for (const row of rows.genres) genres.add(row);
        for (const row of rows.years) years.add(row);
      }
      const value = {
        artists: [...artists.values()],
        albums: [...albums.values()],
        tracks: [...tracks.values()],
        genres: [...genres],
        years: [...years],
      };
      if (held.article && admission.current())
        articleMatches.set(held.article, { scope: held, value });
      return value;
    });
  return createMemo(() => {
    const override = supplied();
    if (override) return override;
    const entity = reference();
    const source = catalogueSource(entity);
    const indexed = retainedMatches(selection?.()) ?? lookup?.current();
    if (indexed)
      return biographyLinker(
        indexed.artists,
        entity ?? "",
        {
          ...indexed,
          years: [
            ...indexed.years,
            ...library.albums().flatMap(({ year }) => (year == null ? [] : [year])),
          ],
        },
        source,
      );
    return biographyLinker(
      library.artists(),
      entity ?? "",
      {
        albums: library.albums(),
        tracks: library.publicSnapshot(source)?.tracks ?? [],
      },
      source,
    );
  });
}

/** Match the formatted text as a whole and retain its catalogue links across history traversal. */
export function createBiographyArticleLinker(
  article: Accessor<WikipediaArticle>,
  reference: Accessor<string | undefined> = () => undefined,
) {
  return createBiographyLinker(
    reference,
    undefined,
    () => readingTypography(article().text, article().language),
    article,
  );
}

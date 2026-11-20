import { batch, createMemo, createSignal, untrack } from "solid-js";
import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { useLibrary } from "./context";
import { CATALOGUE_PAGE_SIZE } from "./demand-catalogue";
import { createDiagnosticRead } from "./diagnostic-read";
import { parseReleaseCategory, type ReleaseCategory } from "./release-types";
import { parseAlbum, type Snapshot } from "./server";
import { referenceSource, type SourceId } from "./sources";

const CAPABILITY = "artist_discography_categories_v1";
const EDITION_LAYOUT = "artist_discography_edition_layout_v1";
const retained = new WeakMap<object, Map<string, ReturnType<typeof parseArtistDiscography>>>();
const RETAINED_WINDOWS = 32;
type Counts = Partial<Record<ReleaseCategory, number>>;
type Contributions = ReturnType<typeof parseArtistDiscography>["contributions"];

/** Validate both independent windows and their totals before admitting a page. */
export function parseArtistDiscography(
  raw: unknown,
  source: SourceId,
  snapshot: Snapshot,
  category: ReleaseCategory | undefined,
  offset: number,
  contributionOffset: number,
) {
  const invalid = () => Error(t("Catalogue Aède invalide."));
  if (!raw || typeof raw !== "object") throw invalid();
  const page = raw as Record<string, unknown>;
  if (
    page.scanned_at !== snapshot.scannedAt ||
    page.catalog_revision !== snapshot.catalogueOnDemand?.revision
  )
    throw Error(t("Le catalogue a changé ; resynchronisez la bibliothèque."));
  const size = CATALOGUE_PAGE_SIZE;
  if (
    page.limit !== size ||
    typeof page.principal !== "boolean" ||
    !page.categories ||
    typeof page.categories !== "object" ||
    Array.isArray(page.categories)
  )
    throw invalid();
  const counts: Counts = {};
  for (const [key, count] of Object.entries(page.categories)) {
    const type = parseReleaseCategory(key);
    if (
      type === "compilation" ||
      typeof count !== "number" ||
      !Number.isSafeInteger(count) ||
      count < 1
    )
      throw invalid();
    counts[type] = count;
  }
  const seen = new Set<string>();
  function window(value: unknown, offset: number) {
    if (!value || typeof value !== "object") throw invalid();
    const { total, items, offset: actual } = value as Record<string, unknown>;
    if (
      typeof total !== "number" ||
      !Number.isSafeInteger(total) ||
      total < 0 ||
      actual !== offset ||
      !Array.isArray(items) ||
      items.length !== Math.min(size, Math.max(0, total - offset))
    )
      throw invalid();
    return {
      offset,
      total,
      items: items.map((value) => {
        const album = parseAlbum(value);
        if (
          !album.reference.startsWith("release:") ||
          referenceSource(album.reference) !== source ||
          seen.has(album.reference) ||
          !album.releaseCategory
        )
          throw invalid();
        seen.add(album.reference);
        return album;
      }),
    };
  }
  const selected = window(page, offset);
  const contributions = window(page.contributions, contributionOffset);
  const expected = category
    ? (counts[category] ?? 0)
    : Object.values(counts).reduce((total, count) => total + count, 0);
  if (
    selected.total !== expected ||
    selected.items.some(
      (album) =>
        album.compilation ||
        album.releaseCategory === "compilation" ||
        (category && album.releaseCategory !== category),
    )
  )
    throw invalid();
  return { counts, principal: page.principal, selected, contributions };
}

/** Keep filter availability across pages, but scope it to one artist, revision and login. */
export function createArtistDiscographyRead(
  reference: () => string,
  category: () => ReleaseCategory | undefined,
  clearMissingCategory: () => void = () => undefined,
  separateEditions: () => boolean = () => false,
) {
  const library = useLibrary();
  const indexed = () => !!library.publicSnapshot(referenceSource(reference()))?.catalogueOnDemand;
  const identity = createMemo(() => {
    const artist = reference();
    const source = referenceSource(artist);
    const owner = library.sessionFor(artist);
    const snapshot = library.publicSnapshot(source);
    return owner && snapshot?.catalogueOnDemand
      ? { artist, source, owner, snapshot, policy: library.parental.viewScope() }
      : undefined;
  });
  const capability = createDiagnosticRead(
    () => identity() || false,
    ({ source, owner }) => sourceCapabilities(source, owner),
    { retainOnError: true, retainWithin: (key) => key.owner },
  );
  const separate = createMemo(
    () => separateEditions() && (capability.current()?.includes(EDITION_LAYOUT) ?? true),
  );
  const cacheKey = createMemo(() => {
    const key = identity();
    return (
      key &&
      JSON.stringify([
        key.artist,
        key.policy,
        key.snapshot.scannedAt,
        key.snapshot.catalogueOnDemand?.revision,
        separate(),
      ])
    );
  });
  const cache = () => {
    const key = identity();
    return key && retained.get(key.owner);
  };
  const active = createMemo(
    () =>
      capability.current()?.includes(CAPABILITY) ??
      (!!cacheKey() &&
        [...(cache()?.keys() ?? [])].some((key) => key.startsWith(cacheKey() + "|"))),
  );
  const selection = createMemo(() => ({
    identity: identity(),
    category: category(),
    separate: separate(),
  }));
  const [pagination, setPagination] = createSignal<{
    scope: ReturnType<typeof selection>;
    offset: number;
  }>();
  const [contributionPaging, setContributionPaging] = createSignal<{
    scope: ReturnType<typeof identity>;
    offset: number;
  }>();
  const offset = () => (pagination()?.scope === selection() ? (pagination()?.offset ?? 0) : 0);
  const contributionOffset = () =>
    contributionPaging()?.scope === identity() ? (contributionPaging()?.offset ?? 0) : 0;
  const [summary, setSummary] = createSignal<{
    scope: ReturnType<typeof identity>;
    counts: Counts;
    principal: boolean;
  }>();
  const [heldContributions, retainContributions] = createSignal<{
    scope: ReturnType<typeof identity>;
    page: Contributions;
  }>();
  const selectedWindow = createMemo(() => ({ selection: selection(), offset: offset() }));
  const [heldSelected, retainSelected] = createSignal<{
    window: ReturnType<typeof selectedWindow>;
    page: ReturnType<typeof parseArtistDiscography>["selected"];
  }>();
  const windowKey = () =>
    cacheKey() + "|" + JSON.stringify([category(), offset(), contributionOffset()]);
  const cached = createMemo(() => cache()?.get(windowKey()));
  const scope = createMemo(() => {
    const current = identity();
    return current && active()
      ? {
          current,
          category: category(),
          separate: separate(),
          window: selectedWindow(),
          offset: offset(),
          contributionOffset: contributionOffset(),
        }
      : false;
  });
  const read = createDiagnosticRead(scope, async (key, admission) => {
    const { artist, owner, source, snapshot } = key.current;
    const id = windowKey();
    const fetched = parseArtistDiscography(
      await requestAede(
        "/api/v1/presentation/albums",
        {
          artist,
          discography: "true",
          ...(key.separate ? { separate_editions: "true" } : {}),
          offset: String(key.offset),
          limit: String(CATALOGUE_PAGE_SIZE),
          ...(key.category ? { release_category: key.category } : {}),
          ...(key.contributionOffset
            ? { contribution_offset: String(key.contributionOffset) }
            : {}),
        },
        "GET",
        null,
        source,
        owner,
      ),
      source,
      snapshot,
      key.category,
      key.offset,
      key.contributionOffset,
    );
    const previous = cached();
    const answer =
      previous && JSON.stringify(previous) === JSON.stringify(fetched) ? previous : fetched;
    if (admission.current())
      batch(() => {
        const windows = retained.get(owner) ?? new Map();
        windows.delete(id);
        windows.set(id, answer);
        if (windows.size > RETAINED_WINDOWS) windows.delete(windows.keys().next().value!);
        retained.set(owner, windows);
        retainSelected({ window: key.window, page: answer.selected });
        retainContributions({ scope: key.current, page: answer.contributions });
        const previous = untrack(summary);
        if (
          previous?.scope !== key.current ||
          previous.principal !== answer.principal ||
          JSON.stringify(previous.counts) !== JSON.stringify(answer.counts)
        ) {
          setSummary({ scope: key.current, counts: answer.counts, principal: answer.principal });
        }
        if (key.category && !answer.counts[key.category]) clearMissingCategory();
      });
    return answer;
  });
  return {
    ...read,
    active,
    indexed,
    selected: () =>
      heldSelected()?.window === selectedWindow() ? heldSelected()?.page : cached()?.selected,
    pendingCapability: () =>
      !!identity() && !active() && capability.current() === undefined && !capability.error(),
    unsupported: () => capability.current()?.includes(CAPABILITY) === false,
    error: () => capability.error() || read.error(),
    contributions: () =>
      heldContributions()?.scope === identity()
        ? heldContributions()?.page
        : cached()?.contributions,
    summary: () => (summary()?.scope === identity() ? summary() : cached()),
    offset,
    contributionOffset,
    setOffset: (offset: number) => setPagination({ scope: selection(), offset }),
    setContributionOffset: (offset: number) => setContributionPaging({ scope: identity(), offset }),
  };
}

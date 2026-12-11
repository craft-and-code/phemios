import { isCollectionMenuId, type CollectionMenuId } from "./collection-menu";
import { t } from "../i18n";
import type { RetainedBiography } from "../library/biography-reading-state";
import {
  batch,
  createEffect,
  createMemo,
  createSignal,
  on,
  onCleanup,
  type Accessor,
} from "solid-js";
import type { CataloguePosition } from "../library/catalogue-window";
import { navigationViewport, restoreElementPosition } from "./scroll-position";
import { parseRoute, sections, type Section } from "./routes";
interface Entry {
  hash: string;
  top: number;
  section?: Section;
  collectionMenu?: CollectionMenuId;
  biographyKey?: number;
  catalogueKey?: number;
  moodTrack?: string;
  origin?: { href: string; label: string; fromBiography?: true };
}
type NavigationOptions = {
  resetScroll?: boolean;
  preserveScroll?: boolean;
  fromBiography?: boolean;
  replace?: boolean;
};
/** Host adapter keeps navigation policy testable without a DOM or a second router. */
export interface NavigationHost {
  current: () => { hash: string; state: unknown };
  push: (hash: string, state: unknown) => void;
  replace: (state: unknown, hash?: string) => void;
  back: () => void;
  top: () => number;
  restore: (top: number, align?: () => boolean | undefined) => void;
  prepareRestore?: (waiting: boolean) => void;
  restoring?: () => boolean;
  cancelRestore?: () => void;
  defer: (fn: () => void) => void;
  listen: (fn: () => void) => () => void;
}
const record = (v: unknown): Record<string, unknown> =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
const safeHash = (hash: unknown): hash is string =>
  typeof hash === "string" && hash.startsWith("#/") && parseRoute(hash).kind !== "not-found";
const isMoodDetail = (route: ReturnType<typeof parseRoute>) =>
  route.kind === "section" &&
  route.section === "moods" &&
  !!route.moodLocation &&
  "id" in route.moodLocation;
function read(hash: string, state: unknown): Entry {
  const value = record(record(state).phemiosNavigation),
    origin = record(value.origin);
  if (
    value.version === 1 &&
    value.hash === hash &&
    typeof value.top === "number" &&
    Number.isFinite(value.top) &&
    value.top >= 0 &&
    value.top <= 2 ** 24
  )
    return {
      hash,
      top: value.top,
      ...(value.section === "home" || sections.some((s) => s.id === value.section)
        ? { section: value.section as Section }
        : {}),
      ...(value.section === "collections" && isCollectionMenuId(value.collectionMenu)
        ? { collectionMenu: value.collectionMenu }
        : {}),
      ...(typeof value.catalogueKey === "number" && Number.isSafeInteger(value.catalogueKey)
        ? { catalogueKey: value.catalogueKey }
        : {}),
      ...(typeof value.biographyKey === "number" && Number.isSafeInteger(value.biographyKey)
        ? { biographyKey: value.biographyKey }
        : {}),
      ...(isMoodDetail(parseRoute(hash)) &&
      typeof value.moodTrack === "string" &&
      value.moodTrack.startsWith("track:")
        ? { moodTrack: value.moodTrack }
        : {}),
      ...(safeHash(origin.href) && typeof origin.label === "string"
        ? {
            origin: {
              href: origin.href,
              label: origin.label,
              ...(origin.fromBiography === true ? { fromBiography: true } : {}),
            },
          }
        : {}),
    };
  return { hash, top: 0 };
}
/** Sections retain their viewport and detail Back restores its exact history entry.
 * Traversal, owner epochs and viewport retirement deliberately share one state machine.
 */
export function createNavigation(
  host: NavigationHost,
  labelFor: (hash: string) => string,
  identity?: Accessor<unknown>,
) {
  const initial = host.current();
  // A previous frontend lifetime cannot establish ownership of retained private display names.
  const [entry, setEntry] = createSignal<Entry>({ hash: initial.hash || "#/home", top: 0 });
  const hash = createMemo(() => entry().hash);
  const route = createMemo(() => parseRoute(hash()));
  const activeSection = createMemo(() => {
    const current = route();
    return current.kind === "section" ? current.section : (entry().section ?? "artists");
  });
  const collectionMenu = createMemo(() => {
    const current = route();
    return current.kind === "section" ? current.collectionMenu : entry().collectionMenu;
  });
  const retirePrivateRoute = (hash: string) => {
    const route = parseRoute(hash);
    return route.kind === "section" && (route.section === "search" || route.section === "moods")
      ? `#/${route.section}`
      : hash;
  };
  const positions = new Map<string, Pick<Entry, "top" | "catalogueKey">>();
  const cataloguePositions = new Map<number, CataloguePosition>();
  let nextCatalogueKey = 0;
  let catalogueViewport:
    | {
        capture: () => CataloguePosition | undefined;
        align?: (position: CataloguePosition) => boolean | undefined;
      }
    | undefined;
  const retainedCatalogue = () => cataloguePositions.get(entry().catalogueKey ?? 0);
  function bindCatalogueViewport(viewport: NonNullable<typeof catalogueViewport>) {
    catalogueViewport = viewport;
    return () => {
      if (catalogueViewport === viewport) catalogueViewport = undefined;
    };
  }
  // The browser stores only a session key. Keep the exact article that was on screen in memory.
  const biographies = new Map<number, { hash: string; reading: RetainedBiography }>();
  let nextBiographyKey = 0;
  const retainedBiography = () => {
    const current = entry();
    const reader =
      current.biographyKey === undefined ? undefined : biographies.get(current.biographyKey);
    return reader?.hash === current.hash ? reader.reading : undefined;
  };
  function retainBiography(reading: RetainedBiography | undefined) {
    const current = entry();
    const currentRoute = route();
    if (
      currentRoute.kind !== "artist" &&
      currentRoute.kind !== "label" &&
      !(currentRoute.kind === "section" && currentRoute.section === "encyclopedia")
    )
      return;
    const { biographyKey, ...other } = current;
    if (!reading && biographyKey === undefined) return;
    if (biographyKey !== undefined) biographies.delete(biographyKey);
    const key = reading && (biographyKey ?? ++nextBiographyKey);
    if (reading && key !== undefined) {
      biographies.set(key, { hash: current.hash, reading });
      if (biographies.size > 16) biographies.delete(biographies.keys().next().value!);
    }
    if (key === biographyKey) return;
    const next = key === undefined ? other : { ...other, biographyKey: key };
    host.replace(wrapped(next));
    setEntry(next);
  }
  let pendingDestination: { hash: string; options: NavigationOptions } | undefined;
  let alive = true,
    backPending = false,
    restoration = 0,
    positionEpoch = crypto.randomUUID(),
    epochResetPending = false,
    loginBoundary = false;
  const wrapped = (value: Entry) => ({
    ...record(host.current().state),
    phemiosNavigation: { version: 1, ...value, positionEpoch },
  });
  host.replace(wrapped(entry()));
  function restore(next: Entry) {
    host.cancelRestore?.();
    const position = cataloguePositions.get(next.catalogueKey ?? 0);
    const align =
      position?.reference || position?.alignLetter
        ? () => catalogueViewport?.align?.(position)
        : undefined;
    host.prepareRestore?.(next.top > 0 || !!align);
    const ticket = ++restoration;
    host.defer(() => {
      if (alive && ticket === restoration && entry().hash === next.hash) {
        host.restore(next.top, align);
        epochResetPending = false;
      }
    });
  }
  function remember() {
    const { catalogueKey: previousKey, ...previous } = entry();
    const restoring = host.restoring?.();
    const top = epochResetPending ? 0 : restoring ? previous.top : host.top();
    const position = !restoring && !epochResetPending ? catalogueViewport?.capture() : undefined;
    let catalogueKey = restoring && !epochResetPending ? previousKey : undefined;
    if (position) {
      catalogueKey = ++nextCatalogueKey;
      cataloguePositions.set(catalogueKey, position);
      if (cataloguePositions.size > 128)
        cataloguePositions.delete(cataloguePositions.keys().next().value!);
    }
    const current = {
      ...previous,
      top: Number.isFinite(top) ? Math.max(0, Math.min(2 ** 24, top)) : 0,
      ...(catalogueKey === undefined ? {} : { catalogueKey }),
    };
    const kind = parseRoute(current.hash).kind;
    if (kind === "section" || kind === "artist") {
      positions.delete(current.hash);
      positions.set(current.hash, { top: current.top, ...(catalogueKey && { catalogueKey }) });
      if (positions.size > 128) positions.delete(positions.keys().next().value!);
    }
    return current;
  }
  if (identity)
    createEffect(
      on(
        identity,
        () => {
          positionEpoch = crypto.randomUUID();
          epochResetPending = true;
          positions.clear();
          cataloguePositions.clear();
          biographies.clear();
          pendingDestination = backPending
            ? { hash: retirePrivateRoute(entry().hash), options: { resetScroll: true } }
            : undefined;
          const next: Entry = { hash: retirePrivateRoute(entry().hash), top: 0 };
          host.replace(wrapped(next), next.hash);
          setEntry(next);
          restore(next);
        },
        { defer: true },
      ),
    );
  const unlisten = host.listen(() => {
    const current = host.current(),
      hash = current.hash || "#/home";
    if (hash === entry().hash && !backPending) return;
    remember();
    const sameOwner =
      record(record(current.state).phemiosNavigation).positionEpoch === positionEpoch;
    // Historical display names and collection context are private to the initiating owner too.
    const next = sameOwner
      ? read(hash, current.state)
      : { hash: loginBoundary ? "#/home" : retirePrivateRoute(hash), top: 0 };
    if (!sameOwner || next.hash !== hash) host.replace(wrapped(next), next.hash);
    const queued = pendingDestination;
    pendingDestination = undefined;
    backPending = false;
    batch(() => {
      setEntry(next);
      restore(next);
      if (queued) navigate(queued.hash, queued.options);
    });
  });
  onCleanup(() => {
    alive = false;
    restoration++;
    positions.clear();
    cataloguePositions.clear();
    biographies.clear();
    pendingDestination = undefined;
    host.cancelRestore?.();
    unlisten();
  });
  /** A new login cannot return into a predecessor's views through browser Back/Forward. */
  function reset() {
    positionEpoch = crypto.randomUUID();
    loginBoundary = true;
    epochResetPending = true;
    positions.clear();
    cataloguePositions.clear();
    biographies.clear();
    catalogueViewport = undefined;
    pendingDestination = backPending
      ? { hash: "#/home", options: { resetScroll: true } }
      : undefined;
    const next: Entry = { hash: "#/home", top: 0 };
    host.replace(wrapped(next), next.hash);
    setEntry(next);
    restore(next);
  }
  function navigate(hash: string, options: NavigationOptions = {}) {
    if (!safeHash(hash)) return false;
    if (backPending) {
      pendingDestination = { hash, options: { ...options } };
      return true;
    }
    if (hash === entry().hash) {
      if (options.resetScroll) {
        positions.delete(hash);
        const { catalogueKey: _, ...current } = entry();
        const next = { ...current, top: 0 };
        host.replace(wrapped(next));
        setEntry(next);
        restore(next);
      }
      return true;
    }
    const current = remember();
    const destination = parseRoute(hash);
    if (isMoodDetail(route()) && destination.kind === "track")
      current.moodTrack = destination.reference;
    host.replace(wrapped(current));
    const position = options.preserveScroll ? { top: current.top } : positions.get(hash);
    const next: Entry = {
      hash,
      ...(options.resetScroll ? { top: 0 } : (position ?? { top: 0 })),
      section: activeSection(),
      ...(collectionMenu() ? { collectionMenu: collectionMenu()! } : {}),
      ...(options.replace
        ? current.origin && { origin: current.origin }
        : {
            origin: {
              href: current.hash,
              label: labelFor(current.hash),
              ...(options.fromBiography ? { fromBiography: true } : {}),
            },
          }),
    };
    if (options.replace) host.replace(wrapped(next), hash);
    else host.push(hash, wrapped(next));
    setEntry(next);
    restore(next);
    return true;
  }
  const backLink = (): Entry["origin"] => {
    const current = route();
    const kind = current.kind;
    const origin = entry().origin;
    if (kind === "section") {
      if (isMoodDetail(current)) {
        const from = origin && parseRoute(origin.href);
        return from?.kind === "section" && from.section === "moods" && !isMoodDetail(from)
          ? origin
          : { href: "#/moods", label: t("Ambiances") };
      }
      if (origin?.fromBiography || current.section === "identify") return origin;
      return current.section === "relations" && current.relationReference
        ? (origin ?? { href: "#/relations", label: t("Relations") })
        : undefined;
    }
    if (kind === "not-found") return undefined;
    return (
      origin ??
      (route().kind === "label"
        ? { href: "#/labels", label: t("Tous les labels") }
        : ["track", "work", "recording"].includes(kind)
          ? { href: "#/tracks", label: t("Toutes les pistes") }
          : ["album", "release-group"].includes(kind)
            ? { href: "#/albums", label: t("Tous les albums") }
            : { href: "#/artists", label: t("Tous les artistes") })
    );
  };
  function goBack() {
    if (backPending) return;
    const fallback = backLink();
    if (isMoodDetail(route()) && fallback && fallback !== entry().origin) {
      navigate(fallback.href, { replace: true, resetScroll: true });
      return;
    }
    if (entry().origin) {
      backPending = true;
      host.back();
    } else {
      if (fallback) navigate(fallback.href);
    }
  }
  /** Re-clicking a view icon returns through its actual history entry and viewport. */
  function toggleSection(section: "settings" | "playback" | "home") {
    const current = route();
    if (backPending) {
      if (current.kind !== "section" || current.section !== section) navigate(`#/${section}`);
      return;
    }
    if (current.kind === "section" && current.section === section) {
      if (entry().origin) goBack();
      else navigate("#/artists");
    } else navigate(`#/${section}`);
  }
  return {
    route,
    /** Resolve the current page with the same live labels used for navigation origins. */
    label: () => labelFor(hash()),
    section: activeSection,
    collectionMenu,
    returnedMoodTrack: () => entry().moodTrack,
    backLink,
    retainedCatalogue,
    bindCatalogueViewport,
    retainedBiography,
    retainBiography,
    reset,
    navigate,
    goBack,
    toggleSection,
  };
}

export type CatalogueViewportNavigation = Pick<
  ReturnType<typeof createNavigation>,
  "retainedCatalogue" | "bindCatalogueViewport"
>;

/** Native and browser hash histories share the same origin/scroll contract. */
export function browserNavigationHost() {
  const [restoring, setRestoring] = createSignal(false);
  let cancelRestore = () => {};
  return {
    current: () => ({ hash: window.location.hash, state: window.history.state }),
    push: (hash, state) => window.history.pushState(state, "", hash),
    replace: (state, hash) => window.history.replaceState(state, "", hash),
    back: () => window.history.back(),
    top: () => navigationViewport(document.getElementById("content"))?.scrollTop ?? 0,
    prepareRestore: setRestoring,
    restoring,
    restore: (top, align) => {
      const element = navigationViewport(document.getElementById("content"));
      const finish = () => setRestoring(false);
      if (element) cancelRestore = restoreElementPosition(element, top, finish, align);
      else finish();
    },
    cancelRestore: () => {
      cancelRestore();
      setRestoring(false);
    },
    defer: (fn) => {
      requestAnimationFrame(fn);
    },
    listen: (fn) => {
      const scrollRestoration = window.history.scrollRestoration;
      window.history.scrollRestoration = "manual";
      window.addEventListener("popstate", fn);
      window.addEventListener("hashchange", fn);
      return () => {
        window.removeEventListener("popstate", fn);
        window.removeEventListener("hashchange", fn);
        window.history.scrollRestoration = scrollRestoration;
      };
    },
  } satisfies NavigationHost;
}

import type { Route, Section } from "./routes";
import { createSignal, onCleanup, type Accessor } from "solid-js";
import { catalogueCardOffset, scrollToAlbum, visibleCatalogueRow } from "../library/alphabet";
import { navigationViewport } from "./scroll-position";
import { isCollectionMenuId } from "./collection-menu";
import type { FilterScope } from "./scoped-filters";
export type CatalogPresentation = "list" | "grid" | "cover-flow";
export type CatalogueLayoutChange = (apply: () => void, next?: CatalogPresentation) => void;
/** Keep a visible card when a local catalogue changes layout. */
export function createCardLayoutRetention(
  content: () => HTMLElement | undefined,
  selector: string,
) {
  let frame: number | undefined;
  const cancel = () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = undefined;
  };
  onCleanup(cancel);
  return (apply: () => void, flowReference?: string, enterFlow?: (reference: string) => void) => {
    cancel();
    const root = content();
    const viewport = navigationViewport(root?.closest("main,[data-alphabet-viewport]") ?? null);
    const top = viewport?.scrollTop ?? 0;
    const row =
      flowReference === undefined && (top > 1 || enterFlow)
        ? visibleCatalogueRow(root, selector)
        : undefined;
    const reference = flowReference || row?.dataset.cardReference || row?.dataset.albumReference;
    const offset = row ? catalogueCardOffset(row) : 0;
    if (enterFlow && reference) enterFlow(reference);
    apply();
    if (enterFlow || !viewport) return;

    frame = requestAnimationFrame(() => {
      frame = undefined;
      const target =
        row?.isConnected && content()?.contains(row)
          ? row
          : reference &&
            Array.from(content()?.querySelectorAll<HTMLElement>(selector) ?? []).find(
              (card) => (card.dataset.cardReference ?? card.dataset.albumReference) === reference,
            );
      if (target) {
        const height = target.getBoundingClientRect().height;
        scrollToAlbum(target, Math.max(2 - height, offset));
      } else if (viewport?.isConnected && viewport.scrollTop !== top) {
        viewport.scrollTo({ top, behavior: "instant" });
      }
    });
  };
}

/** These catalogue views share continuous browsing in every presentation. */
export function continuousAlbumCatalogue(section: Section): boolean {
  return ["albums", "boxsets", "compilations"].includes(section);
}

/** Only album catalogs expose three presentations; other lists retain list/grid selection. */
export function supportsCoverFlow(scope: FilterScope): boolean {
  return (
    isCollectionMenuId(scope) || ["albums", "boxsets", "compilations", "composers"].includes(scope)
  );
}
/** Presentation choices are session memory per view, independent from private selection filters. */
export function createCatalogPresentation(scope: Accessor<FilterScope>) {
  const [saved, setSaved] = createSignal<Partial<Record<FilterScope, CatalogPresentation>>>({});
  const value = (): CatalogPresentation =>
    saved()[scope()] ??
    (supportsCoverFlow(scope()) && !["boxsets", "compilations"].includes(scope())
      ? "cover-flow"
      : "grid");
  return {
    value,
    resizable: () =>
      value() === "grid" ||
      (value() === "list" && (scope() === "genres" || supportsCoverFlow(scope()))),
    select(next: CatalogPresentation): boolean {
      if (next === "cover-flow" && !supportsCoverFlow(scope())) return false;
      setSaved((held) => ({ ...held, [scope()]: next }));
      return true;
    },
  };
}

/** Views owning their own presentation must not inherit another catalogue's compact ancestor. */
export function catalogShellCompact(
  kind: Route["kind"],
  section: Section,
  compact: boolean,
): boolean {
  return (
    compact &&
    kind !== "label" &&
    !["favourites", "rated", "tags", "artists", "labels", "collections"].includes(section)
  );
}

import { parseRoute, type Route } from "./routes";
import { cdReference } from "../cd/model";
import type { Filters, Interval } from "../library/types";
import type { CatalogPresentation } from "./catalog-presentation";
import {
  applicationReference,
  type createApplicationControls,
} from "../library/application-controls";

/** The same navigation and catalogue controls serve pointer, keyboard and MCP intents. */
export function installNavigationApplicationControls(options: {
  controls: ReturnType<typeof createApplicationControls>;
  route: () => Route;
  navigate: (route: string) => void;
  allowed: (section: string) => boolean;
  hasFilters: () => boolean;
  filters: () => Filters;
  setFilters: (value: Filters) => void;
  years: () => Interval;
  presentation: () => CatalogPresentation;
  selectPresentation: (value: CatalogPresentation) => void;
  coverFlow: () => boolean;
  dateSortAvailable: () => boolean;
  dateSort: () => boolean;
  setDateSort: (value: boolean) => void;
  reverse: () => boolean;
  setReverse: (value: boolean) => void;
}) {
  options.controls.register("navigate", ({ route }, { source }) => {
    const parsed = parseRoute(route);
    if (parsed.kind === "not-found" || !route.startsWith("#/") || route.length > 8192)
      throw Error("Invalid Phémios internal route");
    if (parsed.kind === "section") {
      if (!options.allowed(parsed.section))
        throw Error("This view is unavailable for the current account");
      const targetSource = parsed.targetSource ?? parsed.searchSource;
      if (targetSource && targetSource !== source) throw Error("Origines incompatibles.");
      if (parsed.relationReference)
        route = `#/relations?${new URLSearchParams({ ref: applicationReference(parsed.relationReference, source) })}`;
      if (parsed.dspAlbum)
        route = `#/playback?${new URLSearchParams({ dsp: applicationReference(parsed.dspAlbum, source) })}`;
      options.navigate(route);
    } else if (cdReference(parsed.reference)) {
      options.navigate(route);
    } else {
      const qualified = applicationReference(parsed.reference, source);
      const query = route.indexOf("?");
      let suffix = query < 0 ? "" : route.slice(query);
      if ("trackReference" in parsed && parsed.trackReference)
        suffix = `?${new URLSearchParams({ track: applicationReference(parsed.trackReference, source) })}`;
      options.navigate(`#/${parsed.kind}/${encodeURIComponent(qualified)}${suffix}`);
    }
    return { route: options.route() };
  });
  options.controls.register("filters", ({ values }) => {
    if (!options.hasFilters()) throw Error("The current view does not expose catalogue filters");
    const display = values.display?.replace("_", "-");
    if (display != null && !["grid", "list", "cover-flow"].includes(display))
      throw Error("Invalid catalogue display");
    if (display === "cover-flow" && !options.coverFlow())
      throw Error("Cover Flow is unavailable in this view");
    if (values.sort != null && !["title", "date"].includes(values.sort))
      throw Error("Sort must be title or date");
    if (values.sort === "date" && !options.dateSortAvailable())
      throw Error("Date sorting is available in Albums");
    if (
      values.year != null &&
      (!Number.isInteger(values.year) || values.year < 0 || values.year > 9999)
    )
      throw Error("Invalid year");
    const next = { ...options.filters() };
    if (values.query != null) next.query = values.query;
    if (values.genre != null) {
      next.genre = values.genre || undefined;
      next.genres = [];
    }
    if (values.recent != null) next.recentOnly = values.recent;
    if (values.year != null) {
      next.years = values.year === 0 ? options.years() : [values.year, values.year];
      next.includeUnknownYear = values.year === 0;
    }
    options.setFilters(next);
    if (values.sort != null) options.setDateSort(values.sort === "date");
    if (values.reverse != null) options.setReverse(values.reverse);
    if (display) options.selectPresentation(display as CatalogPresentation);
    return {
      filters: options.filters(),
      display: options.presentation(),
      sort: options.dateSort() ? "date" : "title",
      reverse: options.reverse(),
    };
  });
}

import type { Route } from "./routes";
/** Catalog bounds stay available when returning to lists, but never filter detail pages. */
export function catalogRails(route: Route): boolean {
  return (
    route.kind === "section" &&
    (!!route.collectionMenu ||
      ["artists", "albums", "boxsets", "compilations", "countries", "genres", "composers"].includes(
        route.section,
      ))
  );
}

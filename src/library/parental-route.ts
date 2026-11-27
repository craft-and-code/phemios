import type { Route, Section } from "../navigation/routes";
import { referenceSource, type SourceId } from "./sources";
/** Dispose/refuse account resources on policy failure while preserving anonymous Home and recovery settings. */
export function parentalRouteAllowed(
  route: Route,
  available: (source?: SourceId) => boolean,
  sectionAllowed: (section: Section) => boolean = () => true,
  anonymous = false,
): boolean {
  if ("reference" in route) return available(referenceSource(route.reference));
  if (route.kind !== "section") return available();
  if (route.section === "settings" || (anonymous && route.section === "home")) return true;
  return available() && sectionAllowed(route.collectionMenu ? "collections" : route.section);
}

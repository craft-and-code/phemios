import type { Route, Section } from "../navigation/routes";
import { referenceSource, type SourceId } from "./sources";
/** Dispose/refuse account resources on policy failure while preserving access to recovery settings. */
export function parentalRouteAllowed(
  route: Route,
  available: (source?: SourceId) => boolean,
  sectionAllowed: (section: Section) => boolean = () => true,
): boolean {
  if ("reference" in route) return available(referenceSource(route.reference));
  if (route.kind !== "section") return available();
  if (route.section === "settings") return true;
  return available() && sectionAllowed(route.collectionMenu ? "collections" : route.section);
}

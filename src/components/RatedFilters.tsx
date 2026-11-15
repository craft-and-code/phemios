import type { JSX } from "solid-js";
import { PersonalFilters } from "./PersonalFilters";
import type { PersonalKind } from "../library/personal-items";
export type RatedKind = Exclude<PersonalKind, "collections">;
/** Rating bounds adapt the same controlled header as Favourites. */
export function RatedFilters(props: {
  kind: RatedKind;
  minimum: number;
  maximum: number;
  count?: number | undefined;
  onKind: (kind: RatedKind) => void;
  onRange: (minimum: number, maximum: number) => void;
  children?: JSX.Element;
}) {
  return (
    <PersonalFilters
      mode="ratings"
      kind={props.kind}
      count={props.count}
      onKind={(kind) => {
        if (kind !== "collections") props.onKind(kind);
      }}
      bounds={{ minimum: props.minimum, maximum: props.maximum, onRange: props.onRange }}
    >
      {props.children}
    </PersonalFilters>
  );
}

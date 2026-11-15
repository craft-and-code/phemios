import { Show, type JSX } from "solid-js";
import { PageLoader } from "./PageLoader";
/** Only the initial read replaces the body with an activity indicator. */
export function StatisticsContent(props: {
  busy: boolean;
  ready?: boolean;
  children: JSX.Element;
}) {
  return (
    <Show when={!props.busy || props.ready} fallback={<PageLoader />}>
      {props.children}
    </Show>
  );
}

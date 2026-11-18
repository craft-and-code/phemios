import { Show } from "solid-js";
import { musicEntityLink } from "../library/music-entity";

/** Only catalogue-backed names have a destination. */
export function HistoryMetadataLink(props: { name: string; reference: string | null | undefined }) {
  return (
    <Show when={props.reference} fallback={props.name}>
      {(reference) => (
        <a class="history-context-link" href={musicEntityLink(reference())}>
          {props.name}
        </a>
      )}
    </Show>
  );
}

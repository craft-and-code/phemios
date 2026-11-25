import { createMemo, Show } from "solid-js";
import { t } from "../i18n";
import { collectionDuration } from "../library/detail-format";
import { queueDuration } from "../library/queue-duration";
/** Aggregate a loaded album or selected disc, preserving unknown durations rather than calling them zero. */
export function TrackDurationTotal(props: {
  label?: string;
  showEmpty?: boolean;
  tracks: readonly { reference: string; duration_ms: number | null }[] | undefined;
}) {
  const total = createMemo(() => {
    const rows = props.tracks ?? [];
    return queueDuration(rows, new Map(rows.map((row) => [row.reference, row.duration_ms])));
  });
  return (
    <Show when={props.tracks && (props.tracks.length || props.showEmpty)}>
      <small class="track-duration-total" aria-label={props.label ?? t("Durée totale")}>
        {props.label ?? t("Durée totale")} ·{" "}
        {props.tracks!.length > 0 && total().unknown === props.tracks!.length
          ? t("Inconnue")
          : collectionDuration(total().milliseconds)}
        <Show when={total().unknown > 0 && total().unknown < props.tracks!.length}>
          {" "}
          ·{" "}
          {t(
            total().unknown === 1 ? "{0} durée inconnue" : "{0} durées inconnues",
            total().unknown,
          )}
        </Show>
      </small>
    </Show>
  );
}

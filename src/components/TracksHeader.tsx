import { Show } from "solid-js";
import type { JSX } from "solid-js";
import { t } from "../i18n";
import { TrackPageSize } from "./TrackPageSize";
import { RefreshButton } from "./RefreshButton";
import { StickyHeader } from "./StickyHeader";
/** Page size and read admission stay above the independent track scroller. */
export function TracksHeader(props: {
  identity?: unknown;
  total: number | undefined;
  children?: JSX.Element;
  filters?: JSX.Element;
  offset: number;
  size: number;
  sizes: readonly number[];
  busy: boolean;
  pending: boolean;
  onRefresh: () => void;
  onCancel: () => void;
  onSize: (size: number) => void;
}) {
  return (
    <StickyHeader>
      <div class="section-heading tracks-heading">
        <div class="tracks-header-controls">
          <TrackPageSize value={props.size} sizes={props.sizes} onChange={props.onSize} />
          <RefreshButton
            identity={props.identity}
            busy={props.busy}
            disabled={props.pending && !props.busy}
            onCancel={props.onCancel}
            onRefresh={props.onRefresh}
          />
        </div>
        <Show when={props.total !== undefined}>
          <span>
            {props.total} {props.total === 1 ? t("piste") : t("pistes")} ·{" "}
            {props.total ? props.offset + 1 : 0}–
            {Math.min(props.offset + props.size, props.total ?? 0)}
          </span>
        </Show>
        {props.children}
      </div>
      {props.filters}
    </StickyHeader>
  );
}

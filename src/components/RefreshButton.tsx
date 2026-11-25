import "./RefreshButton.css";
import { IconButton } from "../../packages/ui/IconButton";
import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { ActivityGlyph } from "./ActivityGlyph";
import { createRefreshActivity } from "../library/refresh-activity";
/** Every explicit refresh acknowledges one second; Stop retires its captured request and feedback. */
export function RefreshButton(props: {
  /** Stable account/target identity, independent from the request's busy/revision state. */
  identity?: unknown;
  label?: string;
  children?: JSX.Element;
  busy: boolean;
  /** A retired native read can still hold the transport slot after its visible activity stops. */
  pending?: boolean;
  disabled?: boolean;
  class?: string;
  onRefresh: (event: MouseEvent, signal: AbortSignal) => unknown;
  onCancel?: (() => void) | undefined;
}) {
  const activity = createRefreshActivity(
    () => props.identity,
    () => props.busy,
  );
  const visible = () => props.busy || activity.visible() || activity.pending();
  const disabled = () => props.disabled || (!!props.pending && !visible());
  function refresh(event: MouseEvent) {
    if (disabled()) return;
    if (visible()) {
      activity.clear();
      props.onCancel?.();
    } else {
      const signal = activity.begin();
      try {
        activity.track(signal, props.onRefresh(event, signal));
      } catch (failure) {
        activity.clear();
        throw failure;
      }
    }
  }
  const label = () => (visible() ? t("Arrêter") : (props.label ?? t("Actualiser")));
  const icon = () => (
    <Show when={visible()} fallback={<Icon name="refresh" />}>
      <ActivityGlyph cancellable />
    </Show>
  );
  return (
    <Show
      when={props.children}
      fallback={
        <IconButton
          class={`icon-button quiet refresh-button ${props.class ?? ""}`}
          label={label()}
          icon={icon()}
          disabled={disabled()}
          aria-busy={visible() || undefined}
          onClick={refresh}
        />
      }
    >
      <button
        type="button"
        class={`action-button action-button-with-icon refresh-button ${props.class ?? ""}`}
        disabled={disabled()}
        aria-busy={visible() || undefined}
        aria-label={label()}
        title={label()}
        onClick={refresh}
      >
        {icon()}
        <span>{props.children}</span>
      </button>
    </Show>
  );
}

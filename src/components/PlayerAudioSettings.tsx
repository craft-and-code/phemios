import { createSignal, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";

/** Footer disclosure shared by music and radio, with settings for the current transport. */
export function PlayerAudioSettings(props: {
  disabled?: boolean;
  status?: (() => JSX.Element) | undefined;
  onOpen?: () => void;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}) {
  const [open, setOpen] = createSignal(false);
  let panel!: HTMLDetailsElement, summary!: HTMLElement;
  const label = () => t("Réglages audio");
  return (
    <Show
      when={!props.disabled || !!props.status}
      fallback={
        <button
          type="button"
          class="icon-button audio-settings-disabled"
          disabled
          aria-label={label()}
        >
          <Icon name="settings" />
        </button>
      }
    >
      <details
        class="audio-settings"
        ref={(element) => {
          panel = element;
        }}
        onToggle={(event) => {
          setOpen(event.currentTarget.open);
          props.onOpenChange?.(event.currentTarget.open);
          if (event.currentTarget.open) props.onOpen?.();
        }}
      >
        <summary
          ref={(element) => {
            summary = element;
          }}
          class="icon-button"
          aria-label={label()}
          title={t("Sortie et mode de lecture")}
        >
          <Icon name="settings" />
        </summary>
        <div class="audio-settings-panel">
          <button
            type="button"
            class="icon-button quiet icon-close audio-settings-close"
            aria-label={t("Fermer les réglages audio")}
            title={t("Fermer")}
            onClick={() => {
              panel.open = false;
              summary.focus();
            }}
          >
            <Icon name="close" />
          </button>
          <Show when={open()}>{props.status?.()}</Show>
          <Show when={!props.disabled}>{props.children}</Show>
        </div>
      </details>
    </Show>
  );
}

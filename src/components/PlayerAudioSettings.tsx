import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";

/** Footer disclosure shared by music and radio, with settings for the current transport. */
export function PlayerAudioSettings(props: {
  disabled?: boolean;
  onOpen?: () => void;
  onOpenChange?: (open: boolean) => void;
  children?: JSX.Element;
}) {
  let panel!: HTMLDetailsElement, summary!: HTMLElement;
  const label = () => t("Réglages audio");
  return (
    <Show
      when={!props.disabled}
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
          {props.children}
        </div>
      </details>
    </Show>
  );
}

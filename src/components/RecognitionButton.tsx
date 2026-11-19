import { Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";

export function RecognitionButton(props: {
  disabled?: boolean;
  symbol?: string | undefined;
  onStart: () => void;
}) {
  return (
    <button
      type="button"
      class="icon-button recognition-trigger"
      aria-label={t("Identifier un morceau")}
      title={t(
        props.disabled
          ? "L’identification des morceaux est temporairement désactivée."
          : "Identifier un morceau",
      )}
      disabled={props.disabled}
      onClick={props.onStart}
    >
      <Show
        when={props.symbol && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(props.symbol)}
        fallback={<Icon name="recognition" />}
      >
        <span
          class="recognition-symbol"
          aria-hidden="true"
          style={{ "--recognition-symbol": 'url("' + props.symbol + '")' }}
        />
      </Show>
    </button>
  );
}

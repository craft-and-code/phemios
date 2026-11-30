import { Show, type JSX } from "solid-js";
import { IconButton } from "../../packages/ui/IconButton";
import { SearchClearIcon } from "../../packages/ui/SearchInput";
import { t } from "../i18n";
/** Clearing mixed values is an explicit draft edit, even when their shared display is empty. */
export function TagClearField(props: {
  label: string;
  value: string;
  mixed?: boolean;
  disabled?: boolean;
  onClear: () => void;
  children: JSX.Element;
}) {
  let root!: HTMLDivElement;
  return (
    <div
      onKeyDown={(event) => {
        if (event.key === "Escape") event.preventDefault();
      }}
      class="tag-clear-field"
      ref={(node) => {
        root = node;
      }}
    >
      {props.children}
      <Show when={props.value || props.mixed}>
        <IconButton
          class="tag-clear-button"
          size="compact"
          label={t("Effacer {0}", props.label)}
          icon={<SearchClearIcon />}
          disabled={props.disabled}
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            props.onClear();
            root.querySelector<HTMLInputElement | HTMLTextAreaElement>("input,textarea")?.focus();
          }}
        />
      </Show>
    </div>
  );
}

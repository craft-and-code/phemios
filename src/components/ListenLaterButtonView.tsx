import { IconButton } from "../../packages/ui/IconButton";
import { createSignal, Show } from "solid-js";
import { Icon } from "./Icon";
import { t } from "../i18n";
import "./ListenLaterButton.css";
/** Pointer/touch/keyboard affordance remains independent of the cover navigation and Play. */
export function ListenLaterButtonView(props: {
  title: string;
  placement?: "cover" | "header" | undefined;
  selected: boolean | "mixed";
  disabled?: boolean | undefined;
  hint?: string | undefined;
  onToggle: () => Promise<void>;
}) {
  const [pending, setPending] = createSignal(false);
  const label = () =>
    props.selected === true
      ? t("Retirer {0} de À écouter plus tard", props.title)
      : t("Ajouter {0} à À écouter plus tard", props.title);
  return (
    <IconButton
      icon={
        <>
          <Icon name="listen-later" />
          <Show when={props.selected === true}>
            <Icon name="listen-later-remove" class="cover-removal-icon" />
          </Show>
        </>
      }
      class="icon-button play-action cover-play cover-listen-later"
      classList={{
        "listen-later-header": props.placement === "header",
        selected: props.selected === true,
        partial: props.selected === "mixed",
      }}
      label={label()}
      title={props.hint || label()}
      aria-pressed={props.selected}
      aria-busy={pending()}
      disabled={props.disabled || pending()}
      onClick={async (event) => {
        event.preventDefault();
        event.stopPropagation();
        if (props.disabled || pending()) return;
        setPending(true);
        try {
          await props.onToggle();
        } finally {
          setPending(false);
        }
      }}
    />
  );
}

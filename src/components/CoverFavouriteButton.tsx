import { IconButton } from "../../packages/ui/IconButton";
import { createSignal, Show } from "solid-js";
import { t } from "../i18n";
import { Icon } from "./Icon";

/** The shared heart is an independent action on a cover. */
export function CoverFavouriteButton(props: {
  title: string;
  selected: boolean;
  disabled?: boolean | undefined;
  hint?: string | undefined;
  onToggle: (selected: boolean) => void | Promise<void>;
}) {
  const [pending, setPending] = createSignal(false);
  const label = () =>
    props.selected
      ? t("Retirer {0} des favoris", props.title)
      : t("Ajouter {0} aux favoris", props.title);
  return (
    <IconButton
      icon={
        <>
          <Icon name="heart" />
          <Show when={props.selected}>
            <Icon name="heart-minus" class="cover-removal-icon" />
          </Show>
        </>
      }
      class="icon-button cover-play play-action cover-favourite"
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
          await props.onToggle(!props.selected);
        } finally {
          setPending(false);
        }
      }}
    />
  );
}

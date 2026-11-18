import { Show } from "solid-js";
import { t } from "../i18n";
import { CoverFavouriteButton } from "./CoverFavouriteButton";
import { StarRating } from "./StarRating";

/** An explicit edit stays outside the cover link; keyboard and touch reveal the same actions. */
export function PersonalCoverControls(props: {
  mode: "ratings" | "favourites";
  title: string;
  rating: number | null;
  favourite?: boolean | undefined;
  disabled?: boolean;
  error?: string;
  onRating: (rating: number | null) => void;
  onFavourite: (selected: boolean) => void | Promise<void>;
}) {
  return (
    <>
      <Show when={props.mode === "favourites"}>
        <CoverFavouriteButton
          title={props.title}
          selected={props.favourite ?? true}
          disabled={props.disabled}
          onToggle={props.onFavourite}
        />
      </Show>
      <Show when={props.mode === "ratings" || props.error}>
        <div
          class="personal-cover-controls"
          classList={{ "personal-cover-error-only": props.mode === "favourites" }}
        >
          <Show when={props.mode === "ratings"}>
            <StarRating
              value={props.rating}
              label={t("Modifier la note de {0}", props.title)}
              disabled={props.disabled}
              onChange={props.onRating}
            />
          </Show>
          <Show when={props.error}>
            <small class="personal-cover-error" role="alert">
              {props.error}
            </small>
          </Show>
        </div>
      </Show>
    </>
  );
}

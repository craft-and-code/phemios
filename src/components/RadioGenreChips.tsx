import { createMemo, Show } from "solid-js";
import { ChoiceChips } from "./ChoiceChips";
import { t } from "../i18n";
import type { radioGenres } from "../radio/genres";
/** Compose the shared capsules from the current page's actual styles and station counts. */
export function RadioGenreChips(props: {
  genres: ReturnType<typeof radioGenres>;
  total: number;
  selected: string | undefined;
  onSelect: (genre: string | undefined) => void;
}) {
  const choices = createMemo(() => props.genres.filter((genre) => genre.count > 1));
  return (
    <Show when={choices().length}>
      <div class="radio-genre-filter">
        <ChoiceChips
          label={t("Genres des radios")}
          allLabel={`${t("Tous")} · ${props.total}`}
          choices={choices().map((genre) => ({
            id: genre.id,
            label: `${genre.label} · ${genre.count}`,
          }))}
          selected={props.selected ? [props.selected] : []}
          showSingleChoice
          onSelect={(genre) => props.onSelect(genre ?? undefined)}
        />
      </div>
    </Show>
  );
}

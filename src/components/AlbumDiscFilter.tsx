import { Show } from "solid-js";
import { ChoiceChips } from "./ChoiceChips";
import { Icon } from "./Icon";
import { t } from "../i18n";
/** Only display selection lives here; the host asks Aède for exact disc playback. */
export function AlbumDiscFilter(props: {
  discs: readonly { disc: number | null }[];
  value: number | null | undefined;
  disabled: boolean;
  onChange: (disc: number | null | undefined) => void;
  onPlay: (disc: number | null) => void;
}) {
  const label = () =>
    props.value === null ? t("Lire le disque non renseigné") : t("Lire le CD {0}", props.value);
  return (
    <div class="album-disc-filters">
      <ChoiceChips
        label={t("Disques du coffret")}
        choices={[...new Set(props.discs.map(({ disc }) => disc))].map((disc) => ({
          id: String(disc ?? 0),
          label: disc === null ? t("Disque non renseigné") : `CD ${disc}`,
        }))}
        selected={props.value === undefined ? [] : [String(props.value ?? 0)]}
        onSelect={(id) => props.onChange(id === undefined ? undefined : Number(id) || null)}
      />
      <Show when={props.value !== undefined}>
        <button
          type="button"
          class="icon-button"
          aria-label={label()}
          title={label()}
          disabled={props.disabled}
          onClick={() => {
            if (props.value !== undefined) props.onPlay(props.value);
          }}
        >
          <Icon name="play" />
        </button>
      </Show>
    </div>
  );
}

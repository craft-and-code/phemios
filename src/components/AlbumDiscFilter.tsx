import { Show } from "solid-js";
import { ChoiceChips } from "./ChoiceChips";
import { Icon } from "./Icon";
import { t } from "../i18n";
import { discLabel } from "../library/album-credit";
/** Only display selection lives here; the host asks Aède for exact disc playback. */
export function AlbumDiscFilter(props: {
  discs: readonly { disc: number | null }[];
  value: number | null | undefined;
  /** A Blu-ray numbers programmes of one disc. */
  programmes?: boolean | undefined;
  disabled: boolean;
  onChange: (disc: number | null | undefined) => void;
  onPlay: (disc: number | null) => void;
}) {
  const label = () =>
    props.value === null || props.value === undefined
      ? t("Lire le disque non renseigné")
      : t(props.programmes ? "Lire le programme {0}" : "Lire le CD {0}", props.value);
  return (
    <div class="album-disc-filters">
      <ChoiceChips
        label={t(props.programmes ? "Programmes du disque" : "Disques du coffret")}
        choices={[...new Set(props.discs.map(({ disc }) => disc))].map((disc) => ({
          id: String(disc ?? 0),
          label: discLabel(disc, props.programmes === true),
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

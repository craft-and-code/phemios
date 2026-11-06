import { For } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
const choices = [
  { key: "summaries", label: "Biographies" },
  { key: "discography", label: "Discographies · albums manquants" },
  { key: "credits", label: "Crédits musicaux · instruments, auteurs et production" },
  { key: "covers", label: "Pochettes" },
  { key: "fanart", label: "Fanart.tv · logos, bannières et arrière-plans" },
  { key: "lyrics", label: "Paroles" },
  { key: "discogs", label: "Discogs · biographies des labels" },
] as const;
type Choice = (typeof choices)[number]["key"];
/** Pure enrichment controls; the settings owner retains persistence and job admission. */
export function EnrichmentOptionsView(props: {
  values: Record<Choice, boolean>;
  onChange: (key: Choice, value: boolean) => void;
}) {
  return (
    <div class="settings-actions">
      <For each={choices}>
        {(choice) => (
          <CheckboxRow
            checked={props.values[choice.key]}
            onChange={(event) => props.onChange(choice.key, event.currentTarget.checked)}
            labelProps={{ class: "check" }}
          >
            {t(choice.label)}
          </CheckboxRow>
        )}
      </For>
    </div>
  );
}

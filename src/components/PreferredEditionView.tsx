import type { JSX } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { t } from "../i18n";
import "./PreferredEdition.css";
/** Same compact select as Preferences; no controls are shown for a single edition. */
export function PreferredEditionView(props: {
  value: string;
  options: readonly { value: string; label: string }[];
  disabled?: boolean;
  conflict?: boolean;
  comparison?: JSX.Element;
  onChange: (value: string) => void;
}) {
  return (
    <div class="preferred-edition">
      <div class="preferred-edition-controls">
        <label>
          {t("Édition à lire par défaut")}
          <ChoiceSelect
            label={t("Édition à lire par défaut")}
            value={props.value}
            options={props.options}
            disabled={props.disabled ?? false}
            onChange={props.onChange}
          />
        </label>
        {props.comparison}
      </div>
      <small role={props.conflict ? "status" : undefined}>
        {props.conflict
          ? t("Plusieurs éditions sont préférées. Choisissez une édition ou effacez la préférence.")
          : t("Ce choix définit l’édition lue et la pochette dans les listes regroupées.")}
      </small>
    </div>
  );
}

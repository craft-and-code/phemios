import { Show } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { t } from "../i18n";
/** One explicit export exception; album inclusion remains unchanged. */
export function M3UOptionsDialog(props: {
  includeExcluded: boolean;
  library?: boolean;
  onInclude: (value: boolean) => void;
  scope?: "album" | "artist" | "both";
  onScope?: (value: "album" | "artist" | "both") => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <ConfirmationDialog
      title={t("Créer ou mettre à jour le M3U")}
      description={
        props.library
          ? t(
              "Les M3U sont enregistrés dans les dossiers de la CDthèque gérée par l’Aède sélectionné. Les fichiers existants des autres dossiers sont conservés.",
            )
          : t(
              "Les pistes exclues sont ignorées par défaut. Cette option ne modifie pas leur exclusion dans l’album.",
            )
      }
      confirmLabel={t("Enregistrer")}
      onConfirm={props.onConfirm}
      onCancel={props.onCancel}
    >
      <div class="m3u-export-options">
        <label>
          {t("Créer le M3U dans")}
          <ChoiceSelect
            label={t("Créer le M3U dans")}
            value={props.scope ?? "album"}
            options={[
              { value: "album", label: t("Dossier de l’album") },
              { value: "artist", label: t("Dossier de l’artiste") },
              { value: "both", label: t("Dossiers de l’album et de l’artiste") },
            ]}
            onChange={(value) => props.onScope?.(value as "album" | "artist" | "both")}
          />
        </label>
        <Show when={!props.library}>
          <CheckboxRow
            checked={props.includeExcluded}
            onChange={(event) => props.onInclude(event.currentTarget.checked)}
          >
            {t("Inclure les pistes exclues")}
          </CheckboxRow>
        </Show>
      </div>
    </ConfirmationDialog>
  );
}

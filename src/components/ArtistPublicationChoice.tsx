import { ChoiceSelect } from "./ChoiceSelect";
import { t } from "../i18n";
import type { ToolPreferences } from "../library/tool-preferences";
/** One persisted choice controls both principal and credited artist publications. */
export function ArtistPublicationChoice(props: {
  value: ToolPreferences["artistPublicationView"];
  onChange: (value: ToolPreferences["artistPublicationView"]) => void;
}) {
  return (
    <label>
      {t("Présentation des publications dans la fiche Artiste")}
      <ChoiceSelect
        label={t("Présentation des publications dans la fiche Artiste")}
        value={props.value}
        onChange={(value) => props.onChange(value as ToolPreferences["artistPublicationView"])}
        options={[
          { value: "filters", label: t("Filtres par type · pastilles") },
          { value: "sections", label: t("Sections séparées par type") },
        ]}
      />
    </label>
  );
}

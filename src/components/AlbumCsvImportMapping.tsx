import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { For } from "solid-js";
import { t } from "../i18n";
import { ChoiceSelect } from "./ChoiceSelect";
import type { AlbumCsvMapping } from "../imports/album-csv-plan";
/** Explicit column choices keep editorial ratings separate from personal stars. */
export function AlbumCsvImportMapping(props: {
  headers: readonly string[];
  mapping: AlbumCsvMapping;
  disabled: boolean;
  onChange: (value: AlbumCsvMapping) => void;
}) {
  const fields: readonly {
    key: Exclude<keyof AlbumCsvMapping, "favourites" | "tagSeparator">;
    label: string;
  }[] = [
    { key: "artist", label: "Artiste" },
    { key: "album", label: "Album" },
    { key: "year", label: "Année" },
    { key: "rating", label: "Étoiles personnelles (1–5)" },
    { key: "loved", label: "Favori" },
    { key: "tags", label: "Étiquettes" },
    { key: "note", label: "Note personnelle" },
  ];
  return (
    <>
      <div class="album-csv-import-fields">
        <For each={fields}>
          {(field) => (
            <label>
              <span>{t(field.label)}</span>
              <ChoiceSelect
                label={t(field.label)}
                value={props.mapping[field.key]}
                disabled={props.disabled}
                options={[
                  { value: "-1", label: t("Ne pas importer") },
                  ...props.headers.map((header, index) => ({
                    value: String(index),
                    label: header,
                  })),
                ]}
                onChange={(value) =>
                  props.onChange({ ...props.mapping, [field.key]: Number(value) })
                }
              />
            </label>
          )}
        </For>
        <label>
          <span>{t("Séparateur des étiquettes")}</span>
          <ChoiceSelect
            value={props.mapping.tagSeparator}
            label={t("Séparateur des étiquettes")}
            disabled={props.disabled}
            options={[
              { value: ";", label: ";" },
              { value: ",", label: "," },
              { value: "|", label: "|" },
            ]}
            onChange={(value) =>
              props.onChange({
                ...props.mapping,
                tagSeparator: value as AlbumCsvMapping["tagSeparator"],
              })
            }
          />
        </label>
      </div>
      <CheckboxRow
        checked={props.mapping.favourites}
        disabled={props.disabled}
        onChange={(event) =>
          props.onChange({ ...props.mapping, favourites: event.currentTarget.checked })
        }
        labelProps={{ class: "checkbox" }}
      >
        {t("Cet export contient uniquement mes albums favoris : les marquer comme favoris")}
      </CheckboxRow>
    </>
  );
}

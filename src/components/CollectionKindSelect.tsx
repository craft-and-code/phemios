import { t } from "../i18n";
import type { CollectionKindFilter } from "../library/collection-kind-filter";
import { ChoiceSelect } from "./ChoiceSelect";

/** The catalogue manager shares its type choices across the list and gallery. */
export function CollectionKindSelect(props: {
  value: CollectionKindFilter;
  onChange: (value: CollectionKindFilter) => void;
}) {
  return (
    <ChoiceSelect
      label={t("Type de collection")}
      value={props.value}
      options={[
        { value: "all", label: t("Tout") },
        { value: "smart", label: t("Intelligentes") },
        { value: "manual", label: t("Manuelles") },
      ]}
      onChange={(value) => {
        if (value === "all" || value === "smart" || value === "manual") props.onChange(value);
      }}
    />
  );
}

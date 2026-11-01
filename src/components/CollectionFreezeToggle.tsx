import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { createUniqueId } from "solid-js";
import { t } from "../i18n";
/** One optional snapshot choice reused by selection and rule creation. */
export function CollectionFreezeToggle(props: {
  checked: boolean;
  disabled: boolean;
  onChange: (value: boolean) => void;
}) {
  const hint = createUniqueId();
  return (
    <div class="collection-freeze-choice">
      <CheckboxRow
        checked={props.checked}
        disabled={props.disabled}
        aria-describedby={hint}
        onChange={(event) => props.onChange(event.currentTarget.checked)}
        labelProps={{ class: "collection-freeze-label" }}
      >
        <span>{t("Figer les résultats dès la création")}</span>
      </CheckboxRow>
      <small id={hint}>
        {t("Conserve les pistes actuelles et la règle d’origine, sans ajout automatique.")}
      </small>
    </div>
  );
}

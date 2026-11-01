import {
  ChoiceSelect as SharedChoiceSelect,
  type ChoiceSelectProps,
} from "../../packages/ui/ChoiceSelect";
import { t } from "../i18n";
/** Localized facade over the canonical shared keyboard/popup control. */
export function ChoiceSelect(props: ChoiceSelectProps) {
  return <SharedChoiceSelect {...props} label={props.label ?? t("Choisir")} />;
}

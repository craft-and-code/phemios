import { For, type JSX } from "solid-js";
import { ActionButton } from "./ActionButton";
import { LibraryPickerRow } from "./LibraryPickerRow";
import { parentalContent, changeParentalContent } from "../library/parental-content";
import type { ParentalPolicy } from "../library/parental-controls";
import { t } from "../i18n";
/** The shared composer supplies additions; every selected restriction stays individually removable. */
export function ParentalContentSelection(props: {
  policy: ParentalPolicy;
  disabled: boolean;
  label: (ref: string) => string;
  onChange: (policy: ParentalPolicy) => void;
  children: JSX.Element;
}) {
  return (
    <section class="parental-content">
      <h3>{t("Éléments masqués")}</h3>
      {props.children}
      <ul class="parental-selected-content">
        <For each={parentalContent(props.policy)}>
          {(ref) => (
            <li>
              <LibraryPickerRow
                title={props.label(ref)}
                detail={
                  ref.startsWith("artist:")
                    ? t("Artiste")
                    : ref.startsWith("release:")
                      ? t("Album")
                      : t("Piste")
                }
                icon={
                  ref.startsWith("artist:")
                    ? "users"
                    : ref.startsWith("release:")
                      ? "disc"
                      : "music"
                }
                action={
                  <ActionButton
                    type="button"
                    icon="close"
                    disabled={props.disabled}
                    aria-label={t("Rendre visible {0}", props.label(ref))}
                    onClick={() => props.onChange(changeParentalContent(props.policy, ref, false))}
                  >
                    {t("Rendre visible")}
                  </ActionButton>
                }
              />
            </li>
          )}
        </For>
      </ul>
    </section>
  );
}

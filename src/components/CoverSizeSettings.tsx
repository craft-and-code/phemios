import { For, Show } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
import { coverSections, type CoverSection, type createCoverSizing } from "../library/cover-sizing";
import { sections } from "../navigation/routes";
import { LibraryCoverSize } from "./LibraryCoverSize";

/** Display the same cover-size scopes that the library controls use. */
export function CoverSizeSettings(props: {
  preferences: ReturnType<typeof createCoverSizing>;
  menuOrder?: readonly string[];
  menuLabel?: (section: CoverSection) => string;
}) {
  const defaultOrder = sections.map(({ id }) => id);
  const ordered = () =>
    (props.menuOrder ?? defaultOrder).filter((id): id is CoverSection =>
      coverSections.some((section) => id === section),
    );
  const prefs = props.preferences;
  const linked = prefs.coverSizesLinked;
  const generalLabel = () =>
    linked() ? t("Taille générale des pochettes") : t("Taille par défaut des pochettes");
  return (
    <fieldset class="cover-size-settings">
      <legend>{t("Taille des pochettes")}</legend>
      <CheckboxRow
        checked={linked()}
        onChange={(event) => {
          const input = event.currentTarget;
          prefs.setCoverSizesLinked(input.checked);
          input.checked = linked();
        }}
      >
        {t("Synchroniser la taille des pochettes entre les vues")}
      </CheckboxRow>
      <div class="cover-size-setting">
        <span>{generalLabel()}</span>
        <LibraryCoverSize preferences={prefs} label={generalLabel()} />
      </div>
      <Show when={!linked()}>
        <p class="muted">
          {t("Les vues sans taille personnalisée utilisent la taille par défaut.")}
        </p>
        <For each={ordered()}>
          {(section) => {
            const label = () =>
              props.menuLabel?.(section) ?? t(sections.find((row) => row.id === section)!.label);
            return (
              <div class="cover-size-setting">
                <span>{label()}</span>
                <LibraryCoverSize
                  preferences={prefs}
                  section={section}
                  label={t("Taille des pochettes · {0}", label())}
                />
              </div>
            );
          }}
        </For>
      </Show>
    </fieldset>
  );
}

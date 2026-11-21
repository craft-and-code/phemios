import { Show, type JSX } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { SelectionFilterEnd } from "./SelectionFilterEnd";
import { StarRating } from "./StarRating";
import { t } from "../i18n";
import "./PersonalFilters.css";
import type { PersonalKind, PersonalSelectionMode } from "../library/personal-items";
/** Optional rating bounds belong only to Notes; type, count and actions share the same header. */
export interface PersonalFiltersProps {
  mode: PersonalSelectionMode;
  kind: PersonalKind;
  count?: number | undefined;
  onKind: (kind: PersonalKind) => void;
  bounds?:
    | { minimum: number; maximum: number; onRange: (minimum: number, maximum: number) => void }
    | undefined;
  sizing?: JSX.Element;
  children?: JSX.Element;
}
/** The count describes all admitted matches, including offscreen track pages. */
export function PersonalFilters(props: PersonalFiltersProps) {
  return (
    <div class="selection-filter-row personal-filter-row">
      <div class="personal-filter-controls">
        <label class="rated-kind-select">
          {t("Afficher")}
          <ChoiceSelect
            value={props.kind}
            label={props.mode === "ratings" ? t("Type d’élément noté") : t("Type de favori")}
            options={[
              { value: "all", label: t("Tout") },
              { value: "artists", label: t("Artistes") },
              { value: "albums", label: t("Albums") },
              { value: "tracks", label: t("Pistes") },
              { value: "labels", label: t("Labels") },
              ...(props.mode === "favourites"
                ? [{ value: "collections", label: t("Collections") }]
                : []),
            ]}
            onChange={(value) => {
              if (
                value === "all" ||
                value === "artists" ||
                value === "albums" ||
                value === "tracks" ||
                value === "labels" ||
                (props.mode === "favourites" && value === "collections")
              )
                props.onKind(value);
            }}
          />
        </label>
        <Show when={props.bounds}>
          {(bounds) => (
            <>
              <div class="rated-rating-bound">
                <span>{t("Note minimale")}</span>
                <StarRating
                  value={bounds().minimum}
                  floor={1}
                  label={t("Note minimale")}
                  onChange={(value) => {
                    const next = value ?? 1;
                    bounds().onRange(next, Math.max(next, bounds().maximum));
                  }}
                />
              </div>
              <div class="rated-rating-bound">
                <span>{t("Note maximale")}</span>
                <StarRating
                  value={bounds().maximum}
                  floor={5}
                  label={t("Note maximale")}
                  onChange={(value) => {
                    const next = value ?? 5;
                    bounds().onRange(Math.min(next, bounds().minimum), next);
                  }}
                />
              </div>
            </>
          )}
        </Show>
      </div>
      <SelectionFilterEnd count={props.count} sizing={props.sizing}>
        {props.children}
      </SelectionFilterEnd>
    </div>
  );
}

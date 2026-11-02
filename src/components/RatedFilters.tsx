import { Show, type JSX } from "solid-js";
import { ChoiceSelect } from "./ChoiceSelect";
import { ResultCount } from "./ResultCount";
import { StarRating } from "./StarRating";
import { t } from "../i18n";
export type RatedKind = "all" | "albums" | "tracks" | "artists";
/** One controlled filter bar keeps entity type and star bounds independent of account/network state. */
export function RatedFilters(props: {
  kind: RatedKind;
  minimum: number;
  maximum: number;
  count?: number | undefined;
  onKind: (kind: RatedKind) => void;
  onRange: (minimum: number, maximum: number) => void;
  children?: JSX.Element;
}) {
  return (
    <div class="selection-filter-row">
      <label class="rated-kind-select">
        {t("Afficher")}
        <ChoiceSelect
          value={props.kind}
          label={t("Type d’élément noté")}
          options={[
            { value: "all", label: t("Tout") },
            { value: "albums", label: t("Albums") },
            { value: "tracks", label: t("Titres") },
            { value: "artists", label: t("Artistes") },
          ]}
          onChange={(value) => {
            if (value === "all" || value === "albums" || value === "tracks" || value === "artists")
              props.onKind(value);
          }}
        />
      </label>
      <div class="rated-rating-bound">
        <span>{t("Note minimale")}</span>
        <StarRating
          value={props.minimum}
          floor={1}
          label={t("Note minimale")}
          onChange={(value) => {
            const next = value ?? 1;
            props.onRange(next, Math.max(next, props.maximum));
          }}
        />
      </div>
      <div class="rated-rating-bound">
        <span>{t("Note maximale")}</span>
        <StarRating
          value={props.maximum}
          floor={5}
          label={t("Note maximale")}
          onChange={(value) => {
            const next = value ?? 5;
            props.onRange(Math.min(next, props.minimum), next);
          }}
        />
      </div>
      <Show when={props.count !== undefined}>
        <span class="rated-result-count">
          <ResultCount value={props.count ?? 0} />
        </span>
      </Show>
      <div class="rated-actions">{props.children}</div>
    </div>
  );
}

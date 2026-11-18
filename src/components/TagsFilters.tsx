import { For, Show, type JSX } from "solid-js";
import { SelectionFilterEnd } from "./SelectionFilterEnd";
import { normalizeName } from "../library/filtering";
import { selectTags, additiveCountrySelection, isMac } from "../library/selection";
import { t } from "../i18n";
/** Controlled vocabulary and actions keep the personal Tags header independent of account reads. */
export function TagsFilters(props: {
  vocabulary: readonly { key: string; label: string; count: number }[];
  query: string;
  selected: readonly string[];
  onSelect: (tags: readonly string[]) => void;
  count?: number | undefined;
  sizing?: JSX.Element;
  children?: JSX.Element;
}) {
  return (
    <div class="selection-filter-row tags-filter-row">
      <div class="tags-filter-choices">
        <Show
          when={
            props.vocabulary.length > 1 ||
            props.selected.some((value) => !props.vocabulary.some(({ key }) => key === value))
          }
        >
          <div class="tag-choices" aria-label={t("Choisir une étiquette")}>
            <button aria-pressed={!props.selected.length} onClick={() => props.onSelect([])}>
              {t("Toutes les étiquettes")}
            </button>
            <For
              each={props.vocabulary.filter((tag) =>
                normalizeName(tag.label).includes(normalizeName(props.query)),
              )}
            >
              {(tag) => (
                <button
                  aria-pressed={props.selected.includes(tag.key)}
                  onClick={(event) =>
                    props.onSelect(
                      selectTags(props.selected, tag.key, additiveCountrySelection(event, isMac())),
                    )
                  }
                  title={t("{0} élément(s) tagué(s)", tag.count)}
                >
                  {tag.label}
                  <span class="tag-count">{tag.count}</span>
                </button>
              )}
            </For>
          </div>
        </Show>
      </div>
      <SelectionFilterEnd count={props.count} sizing={props.sizing}>
        {props.children}
      </SelectionFilterEnd>
    </div>
  );
}

import { SearchInput } from "./SearchField";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { For } from "solid-js";
import { t } from "../i18n";
import { radioEnterSearch, type RadioCriteria } from "../radio/search";
/** All three text fields share explicit native Enter submission; HTTPS is below the fields. */
export function RadioSearch(props: {
  value: RadioCriteria;
  change: (value: Partial<RadioCriteria>) => void;
  submit: () => void;
  busy: boolean;
  httpsOnly?: boolean;
  available: boolean;
}) {
  return (
    <form
      class="radio-search"
      onSubmit={(event) => {
        event.preventDefault();
        props.submit();
      }}
      onKeyDown={(event) => {
        const input = event.target;
        if (
          input instanceof HTMLInputElement &&
          radioEnterSearch(event.key, event.isComposing || event.keyCode === 229, input.type)
        ) {
          event.preventDefault();
          event.currentTarget.requestSubmit();
        }
      }}
    >
      <div class="radio-search-fields">
        <For
          each={[
            { key: "name" as const, label: t("Station"), placeholder: t("Nom de la station…") },
            { key: "tag" as const, label: t("Style"), placeholder: t("rock, jazz, classical…") },
          ]}
        >
          {(field) => (
            <label>
              {t(field.label)}
              <SearchInput
                enterkeyhint="search"
                maxlength="256"
                placeholder={t(field.placeholder)}
                value={props.value[field.key]}
                onInput={(event) => props.change({ [field.key]: event.currentTarget.value })}
              />
            </label>
          )}
        </For>
      </div>
      <div class="radio-search-actions">
        <CheckboxRow
          checked={props.httpsOnly || props.value.secureOnly}
          disabled={props.httpsOnly}
          onChange={(event) => props.change({ secureOnly: event.currentTarget.checked })}
          labelProps={{ class: "radio-secure" }}
        >
          {t("Flux HTTPS uniquement")}
        </CheckboxRow>
        <button type="submit" class="primary" disabled={props.busy || !props.available}>
          {props.busy ? t("Recherche…") : t("Explorer les stations")}
        </button>
      </div>
    </form>
  );
}

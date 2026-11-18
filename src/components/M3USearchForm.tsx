import { t } from "../i18n";
import { SearchInput } from "./SearchField";

/** The local M3U query remains editable until the user submits it. */
export function M3USearchForm(props: {
  draft: string;
  onDraft: (value: string) => void;
  onSearch: () => void;
}) {
  return (
    <form
      class="m3u-filter"
      onSubmit={(event) => {
        event.preventDefault();
        props.onSearch();
      }}
    >
      <SearchInput
        maxlength="120"
        aria-label={t("Rechercher les listes M3U")}
        placeholder={t("Rechercher les listes M3U")}
        value={props.draft}
        onInput={(event) => props.onDraft(event.currentTarget.value)}
      />
      <button type="submit">{t("Rechercher")}</button>
    </form>
  );
}

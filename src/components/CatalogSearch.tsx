import { t } from "../i18n";
import { Icon } from "./Icon";
import { SearchField } from "./SearchField";
import { searchInputLimit, validSearchInput } from "../library/search-input";
/** Submit a literal global query independently of the current page's retained filters. */
export function CatalogSearch(props: {
  value: string;
  onInput: (value: string) => void;
  onSearch?: (value: string) => void;
  inputRef?: (input: HTMLInputElement) => void;
}) {
  let field: HTMLInputElement | undefined;
  return (
    <SearchField
      onSearchSubmit={(event) => {
        event.preventDefault();
        const value = props.value.trim();
        if (!validSearchInput(value)) {
          field?.setCustomValidity(t("Cette recherche dépasse la longueur autorisée."));
          field?.reportValidity();
          return;
        }
        if (value) props.onSearch?.(value);
      }}
      leading={
        <a
          class="advanced-search-action"
          href="#/advanced-search"
          title={t("Recherche avancée")}
          aria-label={t("Recherche avancée")}
        >
          <Icon name="search" />
          <span>{t("Avancée")}</span>
        </a>
      }
      ref={(element) => {
        field = element;
        props.inputRef?.(element);
      }}
      maxlength={searchInputLimit}
      aria-label={t("Rechercher dans toutes les sources")}
      placeholder={t("Artiste, album, piste, radio ou podcast…")}
      value={props.value}
      onInput={(event) => {
        event.currentTarget.setCustomValidity("");
        props.onInput(event.currentTarget.value);
      }}
    />
  );
}

import { createUniqueId, Show } from "solid-js";
import { IconButton } from "../../packages/ui";
import { t } from "../i18n";
import { ChoiceChips } from "./ChoiceChips";
import { EmptyState } from "./EmptyState";
import { Icon } from "./Icon";
import { PageLoader } from "./PageLoader";

/** Browse suggested artists or open a search match directly in Relations. */
export function RelationStart(props: {
  query: string;
  onInput: (value: string) => void;
  onSearch: () => void;
  points: readonly { href: string; label: string }[];
  results: readonly { href: string; label: string }[];
  loading: boolean;
  error: string;
  truncated: boolean;
}) {
  const field = createUniqueId();
  return (
    <>
      <h1>{t("Relations")}</h1>
      <form
        class="relation-picker"
        role="search"
        onSubmit={(event) => {
          event.preventDefault();
          if (props.query.trim()) props.onSearch();
        }}
      >
        <label for={field}>{t("Point de départ")}</label>
        <div class="search">
          <input
            id={field}
            type="search"
            autocomplete="off"
            value={props.query}
            maxLength={512}
            onInput={(event) => props.onInput(event.currentTarget.value)}
          />
          <IconButton
            class="relation-search-submit"
            size="row"
            type="submit"
            label={t("Rechercher")}
            icon={<Icon name="search" />}
            disabled={!props.query.trim()}
          />
        </div>
      </form>
      <Show
        when={props.query.trim()}
        fallback={
          <Show
            when={props.points.length}
            fallback={<EmptyState icon="graph">{t("Aucun artiste disponible.")}</EmptyState>}
          >
            <ChoiceChips label={t("Artistes de départ proposés")} links={props.points} />
          </Show>
        }
      >
        <Show when={props.loading}>
          <PageLoader result />
        </Show>
        <Show when={props.error}>
          <p class="notice" role="status">
            {props.error}
          </p>
        </Show>
        <Show when={props.results.length}>
          <ChoiceChips label={t("Résultats de recherche")} links={props.results} />
        </Show>
        <Show when={!props.loading && !props.error && !props.results.length}>
          <EmptyState icon="search">{t("Aucun résultat.")}</EmptyState>
        </Show>
        <Show when={props.truncated}>
          <p class="muted">{t("Affinez la recherche pour voir d’autres résultats.")}</p>
        </Show>
      </Show>
    </>
  );
}

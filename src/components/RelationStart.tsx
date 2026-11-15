import { createComputed, createSignal, createUniqueId, Match, Show, Switch } from "solid-js";
import { createStore, reconcile } from "solid-js/store";
import { IconButton } from "../../packages/ui";
import { t } from "../i18n";
import { ChoiceChips } from "./ChoiceChips";
import { EmptyState } from "./EmptyState";
import { Icon } from "./Icon";
import { PageLoader } from "./PageLoader";
import { SearchField } from "./SearchField";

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
  const [composing, setComposing] = createSignal(false);
  // Keep the focused link mounted when another engine appends its results.
  const [links, setLinks] = createStore<Pick<typeof props, "points" | "results">>({
    points: [],
    results: [],
  });
  createComputed(() => {
    setLinks(
      "points",
      reconcile(
        props.points.map((point) => ({ ...point })),
        { key: "href" },
      ),
    );
    setLinks(
      "results",
      reconcile(
        props.results.map((result) => ({ ...result })),
        { key: "href" },
      ),
    );
  });
  return (
    <>
      <h1 class="page-title">{t("Relations")}</h1>
      <div class="relation-picker">
        <label for={field}>{t("Point de départ")}</label>
        <SearchField
          id={field}
          value={props.query}
          maxlength={512}
          onCompositionStart={() => setComposing(true)}
          onCompositionEnd={(event) => {
            setComposing(false);
            props.onInput(event.currentTarget.value);
          }}
          onInput={(event) => {
            if (!composing() && !event.isComposing) props.onInput(event.currentTarget.value);
          }}
          onSearchSubmit={(event) => {
            event.preventDefault();
            if (!composing() && props.query.trim()) props.onSearch();
          }}
          trailing={
            <IconButton
              class="relation-search-submit"
              size="row"
              type="submit"
              label={t("Rechercher")}
              icon={<Icon name="search" />}
              disabled={composing() || !props.query.trim()}
            />
          }
        />
      </div>
      <Show
        when={props.query.trim()}
        fallback={
          <Switch fallback={<EmptyState icon="graph">{t("Aucun artiste disponible.")}</EmptyState>}>
            <Match when={props.points.length}>
              <ChoiceChips label={t("Artistes de départ proposés")} links={links.points} />
            </Match>
            <Match when={props.loading}>
              <PageLoader label={t("Chargement des artistes…")} result />
            </Match>
            <Match when={props.error}>
              <p class="notice" role="status">
                {props.error}
              </p>
            </Match>
          </Switch>
        }
      >
        <Show when={props.results.length}>
          <ChoiceChips label={t("Résultats de recherche")} links={links.results} />
        </Show>
        <Show when={props.error}>
          <p class="notice" role="status">
            {props.error}
          </p>
        </Show>
        <Show when={!props.loading && !props.error && !props.results.length}>
          <EmptyState icon="search">{t("Aucun résultat.")}</EmptyState>
        </Show>
        <Show when={props.truncated}>
          <p class="muted">{t("Affinez la recherche pour voir d’autres résultats.")}</p>
        </Show>
        <Show when={props.loading}>
          <PageLoader result />
        </Show>
      </Show>
    </>
  );
}

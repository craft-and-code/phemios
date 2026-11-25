import { IconButton } from "../../packages/ui/IconButton";
import { SearchInput } from "./SearchField";
import { Icon } from "./Icon";
import { Show, createMemo, createSignal } from "solid-js";
import type { PodcastDirectory, PodcastShow } from "../podcasts/directory";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Feedback } from "./Feedback";
import { PodcastGallery } from "./PodcastGallery";
import { countryName, t } from "../i18n";
/** Props-only directory cards keep feed acquisition and account permissions in their host. */
export function PodcastDirectoryView(props: {
  selected?: string | undefined;
  country: string;
  term: string;
  data?: PodcastDirectory | undefined;
  busy: boolean;
  error: string;
  available: boolean;
  canSubscribe: boolean;
  subscribing: boolean;
  onCountry: (country: string) => void;
  onTerm: (term: string) => void;
  onSearch: () => void;
  onRefresh: () => void;
  onReload?: (() => void) | undefined;
  onChoose: (show: PodcastShow) => void;
}) {
  const [order, setOrder] = createSignal("provider");
  const items = createMemo(() => {
    const rows = [...(props.data?.items ?? [])];
    return order() === "reverse"
      ? rows.reverse()
      : order() === "alphabet"
        ? rows.sort((a, b) => a.title.localeCompare(b.title))
        : rows;
  });
  return (
    <section class="podcast-discovery" aria-label={t("Découvrir des podcasts")}>
      <form
        class="podcast-directory-search"
        onSubmit={(event) => {
          event.preventDefault();
          if (props.available && !props.busy && !props.subscribing) props.onSearch();
        }}
      >
        <label>
          {t("Pays")}
          <ChoiceSelect
            label={t("Pays du catalogue podcasts")}
            value={props.country}
            options={["fr", "be", "ch", "ca", "gb", "us", "de", "es", "it"].map((value) => ({
              value,
              label: countryName(value.toUpperCase(), value),
            }))}
            onChange={props.onCountry}
            disabled={!props.available || props.busy || props.subscribing}
          />
        </label>
        <label class="podcast-directory-term">
          {t("Rechercher un podcast")}
          <SearchInput
            maxlength="120"
            value={props.term}
            placeholder={t("Nom ou auteur…")}
            onInput={(event) => props.onTerm(event.currentTarget.value)}
          />
        </label>
        <ActionButton
          type="submit"
          icon="search"
          busy={props.busy}
          disabled={!props.available || props.busy || props.subscribing}
        >
          {t("Rechercher")}
        </ActionButton>
        <Show when={props.data?.term}>
          <ActionButton
            type="button"
            icon="back"
            disabled={!props.available || props.busy || props.subscribing}
            onClick={props.onRefresh}
          >
            {t("Retour au classement")}
          </ActionButton>
        </Show>
      </form>
      <p class="muted">
        {t(
          "Catalogue Apple Podcasts. Choisissez une pochette pour consulter et écouter les épisodes. L’abonnement reste une action séparée.",
        )}
      </p>
      <Feedback error message={props.error} />
      <Show when={props.available && props.onReload && !props.data && !props.busy}>
        <ActionButton
          type="button"
          icon="refresh"
          disabled={props.subscribing}
          onClick={() => props.onReload?.()}
        >
          {t("Réessayer")}
        </ActionButton>
      </Show>
      <Show when={props.error && props.data}>
        <p class="notice">
          {t("L’actualisation a échoué. Les derniers résultats chargés restent affichés.")}
        </p>
      </Show>
      <Show when={!props.available}>
        <p class="notice">
          {t(
            "Mettez à jour Phémios pour explorer le catalogue podcasts. Les liens RSS et Apple restent disponibles.",
          )}
        </p>
      </Show>
      <Show when={props.busy}>
        <p role="status" class="job-activity">
          <span class="spinner" aria-hidden="true" />
          {t("Chargement du catalogue podcasts…")}
        </p>
      </Show>
      <Show when={props.subscribing}>
        <p role="status" class="job-activity">
          <span class="spinner" aria-hidden="true" />
          {t("Chargement du podcast…")}
        </p>
      </Show>
      <Show when={props.data}>
        {(data) => (
          <>
            <div class="podcast-directory-heading">
              <h2 tabIndex={-1}>
                {data().term ? t("Résultats de recherche") : t("Podcasts populaires")}
              </h2>
              <div class="podcast-preview-actions">
                <span class="muted">{t("{0} résultat(s)", data().items.length)}</span>
                <IconButton
                  class="icon-button"
                  label={t("Actualiser les podcasts")}
                  title={t("Actualiser les podcasts")}
                  disabled={props.busy || props.subscribing || !props.available}
                  onClick={() => (props.onReload ? props.onReload() : props.onRefresh())}
                  icon={<Icon name="refresh" />}
                />
              </div>
            </div>
            <Show when={data().skipped}>
              <p class="notice">
                {t("{0} entrée(s) du catalogue indisponible(s).", data().skipped)}
              </p>
            </Show>
            <Show when={!data().items.length}>
              <p>{t("Aucun podcast trouvé.")}</p>
            </Show>
            <label class="podcast-directory-order">
              {t("Tri des podcasts")}
              <ChoiceSelect
                label={t("Tri des podcasts")}
                value={order()}
                onChange={setOrder}
                options={[
                  {
                    value: "provider",
                    label: data().term ? t("Ordre du fournisseur") : t("Classement Apple"),
                  },
                  { value: "reverse", label: t("Ordre inverse des résultats") },
                  { value: "alphabet", label: t("Ordre alphabétique") },
                ]}
              />
            </label>
            <Show when={!data().term && order() === "reverse"}>
              <p class="muted">
                {t(
                  "L’ordre inverse concerne uniquement le classement reçu, pas les podcasts les moins populaires du catalogue.",
                )}
              </p>
            </Show>
            <PodcastGallery
              items={items()}
              selected={props.selected}
              disabled={!props.available || props.busy || props.subscribing}
              sourceLinks
              onSelect={(url) => {
                const show = data().items.find((item) => item.url === url);
                if (show) props.onChoose(show);
              }}
            />
          </>
        )}
      </Show>
      <Show when={!props.canSubscribe}>
        <p class="muted">{t("Connectez-vous avec un compte autorisé pour vous abonner.")}</p>
      </Show>
    </section>
  );
}

import { Show } from "solid-js";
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
  onChoose: (show: PodcastShow) => void;
}) {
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
          <input
            type="search"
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
        <ActionButton
          type="button"
          icon="refresh"
          disabled={!props.available || props.busy || props.subscribing}
          onClick={props.onRefresh}
        >
          {t("Classement populaire")}
        </ActionButton>
      </form>
      <p class="muted">
        {t(
          "Catalogue Apple Podcasts. Choisissez une pochette pour consulter et écouter les épisodes. L’abonnement reste une action séparée.",
        )}
      </p>
      <Feedback error message={props.error} />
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
              <span class="muted">{t("{0} résultat(s)", data().items.length)}</span>
            </div>
            <Show when={data().skipped}>
              <p class="notice">
                {t("{0} entrée(s) du catalogue indisponible(s).", data().skipped)}
              </p>
            </Show>
            <Show when={!data().items.length}>
              <p>{t("Aucun podcast trouvé.")}</p>
            </Show>
            <PodcastGallery
              items={data().items}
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

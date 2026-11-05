import { Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { EmptyState } from "./EmptyState";
import { PodcastGallery, type PodcastGalleryItem } from "./PodcastGallery";
/** Exploration keeps the catalogue mounted while an explicitly chosen show exposes its episodes. */
export function PodcastsView(props: {
  discover: boolean;
  busy?: boolean;
  feeds: readonly PodcastGalleryItem[];
  selected: string;
  onDiscover: (discover: boolean) => void;
  onSelect: (url: string) => void;
  onOpenFeed: () => void;
  feedback?: JSX.Element;
  discovery?: JSX.Element;
  detail?: JSX.Element;
}) {
  return (
    <section class="page result-page podcasts-page">
      <header class="podcasts-heading">
        <h1>{t("Podcasts")}</h1>
        <ActionButton icon="plus" disabled={props.busy} onClick={props.onOpenFeed}>
          {t("Ouvrir un flux")}
        </ActionButton>
      </header>
      <div class="podcast-view-switch" role="group" aria-label={t("Vue Podcasts")}>
        <button aria-pressed={props.discover} onClick={() => props.onDiscover(true)}>
          {t("Découvrir")}
        </button>
        <button aria-pressed={!props.discover} onClick={() => props.onDiscover(false)}>
          {t("Mes abonnements")}
        </button>
      </div>
      {props.feedback}
      <Show
        when={props.discover}
        fallback={
          <section aria-label={t("Abonnements podcasts")}>
            <div class="podcast-directory-heading">
              <h2>{t("Mes abonnements")}</h2>
              <span class="muted">
                {t(props.feeds.length === 1 ? "{0} podcast" : "{0} podcasts", props.feeds.length)}
              </span>
            </div>
            <Show
              when={props.feeds.length}
              fallback={
                <>
                  <EmptyState icon="podcast">{t("Aucun podcast enregistré.")}</EmptyState>
                  <ActionButton icon="search" onClick={() => props.onDiscover(true)}>
                    {t("Découvrir des podcasts")}
                  </ActionButton>
                </>
              }
            >
              <PodcastGallery
                items={props.feeds}
                selected={props.selected}
                disabled={!!props.busy}
                onSelect={props.onSelect}
              />
            </Show>
          </section>
        }
      >
        {props.discovery}
      </Show>
      {props.detail}
    </section>
  );
}

import { createEffect, createMemo, on, Show, type JSX } from "solid-js";
import { t, locale } from "../i18n";
import { ActionButton } from "./ActionButton";
import { EmptyState } from "./EmptyState";
import { PodcastGallery, type PodcastGalleryItem } from "./PodcastGallery";
/** Exploration keeps the catalogue mounted while an explicitly chosen show exposes its episodes. */
export function PodcastsView(props: {
  discover: boolean;
  focused?: boolean;
  onBack?: () => void;
  busy?: boolean;
  feeds: readonly PodcastGalleryItem[];
  selected: string;
  onDiscover: (discover: boolean) => void;
  onSelect: (url: string) => void;
  onOpenFeed: () => void;
  feedback?: JSX.Element;
  discovery?: JSX.Element;
  detail?: JSX.Element;
  subscriptionActions?: JSX.Element;
}) {
  const feeds = createMemo(() =>
    [...props.feeds].sort(
      (a, b) =>
        a.title.localeCompare(b.title, locale(), { sensitivity: "base", numeric: true }) ||
        a.url.localeCompare(b.url),
    ),
  );
  let listing: HTMLDivElement | undefined, detail: HTMLDivElement | undefined;
  createEffect(
    on(
      () => props.focused,
      (focused, previous) => {
        if (!focused && !previous) return;
        queueMicrotask(() => {
          const target = focused ? detail : listing;
          if (props.focused !== focused || !target?.isConnected) return;
          target.querySelector<HTMLElement>("h2, h3")?.focus({ preventScroll: true });
        });
      },
    ),
  );
  return (
    <section class="page result-page podcasts-page" aria-label={t("Podcasts")}>
      <div class="podcast-toolbar">
        <div class="podcast-view-switch" role="group" aria-label={t("Vue Podcasts")}>
          <button aria-pressed={props.discover} onClick={() => props.onDiscover(true)}>
            {t("Découvrir")}
          </button>
          <button aria-pressed={!props.discover} onClick={() => props.onDiscover(false)}>
            {t("Mes abonnements")}
          </button>
        </div>
        <ActionButton icon="plus" disabled={props.busy} onClick={props.onOpenFeed}>
          {t("Ouvrir un flux")}
        </ActionButton>
      </div>
      {props.feedback}
      <div class="podcast-listing" ref={(element) => (listing = element)} hidden={props.focused}>
        <Show
          when={props.discover}
          fallback={
            <section aria-label={t("Abonnements podcasts")}>
              <div class="podcast-directory-heading">
                <h2 tabIndex={-1}>{t("Mes abonnements")}</h2>
                <div class="podcast-preview-actions">
                  <span class="muted">
                    {t(
                      props.feeds.length === 1 ? "{0} podcast" : "{0} podcasts",
                      props.feeds.length,
                    )}
                  </span>
                  {props.subscriptionActions}
                </div>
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
                  items={feeds()}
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
      </div>
      <Show when={props.focused}>
        <div ref={(element) => (detail = element)} class="podcast-detail-workspace">
          <ActionButton icon="back" onClick={() => props.onBack?.()}>
            {t("Retour aux podcasts")}
          </ActionButton>
          {props.detail}
        </div>
      </Show>
    </section>
  );
}

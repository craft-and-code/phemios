import { RefreshButton } from "../components/RefreshButton";
import { linkResourceBlocks } from "./resource-links";
import {
  WikipediaResourceText,
  WikipediaUnmatchedResources,
} from "../components/WikipediaResourceText";
import { ScrollToTop } from "../components/ScrollToTop";
import { DownloadButton } from "../components/DownloadButton";
import { Icon } from "../components/Icon";
import { createMemo, For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { WikipediaAttribution } from "../components/WikipediaAttribution";
import { readingTypography } from "../library/biography-reading";
import { ActionButton } from "../components/ActionButton";
import { wikipediaBlocks, type WikipediaArticle } from "./wikipedia";
/** Plain-text reading retains revision, author history and licence even when offline. */
export function WikipediaReader(props: {
  identity?: unknown;
  article: WikipediaArticle;
  retained: boolean;
  busy: boolean;
  loading: boolean;
  downloading: boolean;
  native: boolean;
  writable: boolean;
  saving: boolean;
  onBack: () => void;
  onSave: () => void;
  onDownload: () => Promise<boolean>;
  onRefresh: () => void;
  onCancel?: () => void;
  onRemove: () => void;
  renderText?: ((text: string) => JSX.Element) | undefined;
}) {
  let reader!: HTMLElement;
  const reading = createMemo(() =>
    linkResourceBlocks(
      wikipediaBlocks(readingTypography(props.article.text, props.article.language)),
      props.article.externalLinks,
    ),
  );
  const blocks = () => reading().blocks;
  const headings: (HTMLHeadingElement | undefined)[] = [];
  const sections = createMemo(() =>
    blocks().flatMap((block, index) => (block.heading ? [{ text: block.text, index }] : [])),
  );
  return (
    <article
      ref={(element) => {
        reader = element;
      }}
      class="settings-card wikipedia-reader"
    >
      <div class="wikipedia-reader-actions">
        <ActionButton icon="back" onClick={props.onBack}>
          {t("Retour aux articles")}
        </ActionButton>
        <span class="wikipedia-reader-status">
          {t("Wikipédia")} · {props.article.language.toUpperCase()}
          <Show when={props.retained}> · {t("Disponible hors connexion")}</Show>
        </span>
        <div class="wikipedia-reader-tools">
          <RefreshButton
            identity={props.identity}
            label={t("Actualiser l’article depuis Wikipédia")}
            busy={props.loading}
            disabled={!props.native || (props.busy && !props.loading)}
            onRefresh={props.onRefresh}
            onCancel={props.onCancel}
          />
          <button
            class="icon-button quiet"
            disabled={props.busy || !props.writable}
            aria-pressed={props.retained}
            aria-label={
              props.retained
                ? t("Retirer la copie locale")
                : t("Enregistrer pour lire hors connexion")
            }
            title={
              props.retained
                ? t("Retirer la copie locale")
                : t("Enregistrer pour lire hors connexion")
            }
            onClick={() => (props.retained ? props.onRemove() : props.onSave())}
          >
            <Show when={props.saving} fallback={<Icon name="heart" />}>
              <span class="spinner" />
            </Show>
          </button>
          <DownloadButton
            label={t("Télécharger l’article sur cet ordinateur")}
            identity={props.article}
            disabled={!props.native || (props.busy && !props.downloading)}
            busy={props.downloading}
            onClick={props.onDownload}
          />
        </div>
      </div>
      <h2 tabindex="-1">{props.article.title}</h2>
      <WikipediaAttribution article={props.article} />
      <p class="wikipedia-extract-note">
        {t(
          "Texte extrait par Wikipédia, sans images ni tableaux. Consultez l’original pour ses références et sa mise en page complète.",
        )}
      </p>
      <Show when={sections().length > 1}>
        <nav class="biography-toc" aria-label={t("Sommaire")}>
          <h3>{t("Sommaire")}</h3>
          <ol>
            <For each={sections()}>
              {(section) => (
                <li>
                  <button
                    type="button"
                    class="metadata-link"
                    onClick={() => {
                      const heading = headings[section.index];
                      heading?.scrollIntoView({ block: "start", behavior: "smooth" });
                      heading?.focus({ preventScroll: true });
                    }}
                  >
                    {section.text}
                  </button>
                </li>
              )}
            </For>
          </ol>
        </nav>
      </Show>
      <div class="wikipedia-prose" lang={props.article.language}>
        <For each={blocks()}>
          {(block, index) => (
            <Show
              when={block.heading}
              fallback={
                <p>
                  <WikipediaResourceText parts={block.parts} renderText={props.renderText} />
                </p>
              }
            >
              <h3
                ref={(element) => {
                  headings[index()] = element;
                }}
                tabindex="-1"
              >
                {block.text}
              </h3>
            </Show>
          )}
        </For>
      </div>
      <WikipediaUnmatchedResources links={reading().unmatched} />
      <ScrollToTop target={() => reader} contained />
    </article>
  );
}

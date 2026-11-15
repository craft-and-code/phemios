import { WikipediaAttribution } from "./WikipediaAttribution";
import { linkResourceBlocks } from "../encyclopedia/resource-links";
import { WikipediaResourceText, WikipediaUnmatchedResources } from "./WikipediaResourceText";
import { Icon } from "./Icon";
import { ActivityGlyph } from "./ActivityGlyph";
import { DownloadButton } from "./DownloadButton";
import { createEffect, createMemo, createSignal, on, For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { ScrollToTop } from "./ScrollToTop";
import { Feedback } from "./Feedback";
import { wikipediaBlocks, type WikipediaArticle } from "../encyclopedia/wikipedia";
import { readingTypography } from "../library/biography-reading";
import { createBiographyLinker } from "../library/biography-catalog";
import type { BiographyPart } from "../library/biography-links";
/** Literal-text reading keeps private saves and file downloads as separate controlled actions. */
export function ArtistBiography(props: {
  article: WikipediaArticle;
  reference?: string | undefined;
  renderText?: (text: string, linker?: (text: string) => BiographyPart[]) => JSX.Element;
  artist: string;
  photos: readonly string[];
  error?: string;
  onDismissError?: () => void;
  onSave?: ((article: WikipediaArticle) => void) | undefined;
  saved?: boolean;
  saving?: boolean;
  saveDisabled?: boolean;
  saveUnavailable?: string | undefined;
  saveError?: string;
  onDownload?: ((article: WikipediaArticle) => Promise<unknown>) | undefined;
}) {
  let reader!: HTMLElement;
  const linker = props.reference
    ? createBiographyLinker(
        () => props.reference ?? "",
        undefined,
        () => readingTypography(props.article.text, props.article.language),
        () => props.article,
      )
    : undefined;
  const [downloadError, setDownloadError] = createSignal("");
  createEffect(
    on(
      () => props.article,
      () => setDownloadError(""),
    ),
  );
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
      class="artist-biography-reader"
    >
      <p class="eyebrow">{t("BIOGRAPHIE")}</p>
      <div class="biography-reader-heading">
        <h1 tabindex="-1">{props.article.title}</h1>
        <div class="biography-reader-tools">
          <button
            type="button"
            class="icon-button quiet biography-save"
            aria-label={t(
              props.saved ? "Disponible hors connexion" : "Enregistrer pour lire hors connexion",
            )}
            title={
              props.saved
                ? t("Disponible hors connexion")
                : props.saveUnavailable || t("Enregistrer pour lire hors connexion")
            }
            aria-pressed={!!props.saved}
            aria-busy={!!props.saving}
            disabled={!props.onSave || props.saveDisabled || props.saving || props.saved}
            onClick={() => props.onSave?.(props.article)}
          >
            <Show when={props.saving} fallback={<Icon name="heart" />}>
              <ActivityGlyph />
            </Show>
          </button>
          <DownloadButton
            label={t("Télécharger la biographie complète")}
            identity={props.article}
            disabled={!props.onDownload}
            onClick={() => {
              setDownloadError("");
              return props.onDownload?.(props.article);
            }}
            onError={(failure) =>
              setDownloadError(failure instanceof Error ? failure.message : String(failure))
            }
          />
        </div>
      </div>
      <WikipediaAttribution article={props.article} />
      <p class="muted">
        {t(
          "Texte extrait par Wikipédia, sans images ni tableaux. Consultez l’original pour ses références et sa mise en page complète.",
        )}
      </p>
      <Feedback error message={props.error ?? ""} onClose={() => props.onDismissError?.()} />
      <Feedback error message={props.saveError ?? ""} />
      <Feedback error message={downloadError()} onClose={() => setDownloadError("")} />
      <Show when={sections().length > 1}>
        <nav class="biography-toc" aria-label={t("Sommaire")}>
          <h2>{t("Sommaire")}</h2>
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
                    {readingTypography(section.text, props.article.language)}
                  </button>
                </li>
              )}
            </For>
          </ol>
        </nav>
      </Show>
      <Show when={props.photos[0]}>
        {(url) => (
          <figure class="biography-photo">
            <img src={url()} alt={props.artist} />
            <figcaption>{t("Image du catalogue Aède")}</figcaption>
          </figure>
        )}
      </Show>
      <div class="wikipedia-prose">
        <For each={blocks()}>
          {(block, index) => (
            <>
              <Show
                when={block.heading}
                fallback={
                  <p>
                    <WikipediaResourceText
                      parts={block.parts}
                      renderText={
                        props.renderText
                          ? (text) => props.renderText?.(text, linker?.())
                          : undefined
                      }
                    />
                  </p>
                }
              >
                <h2
                  ref={(element) => {
                    headings[index()] = element;
                  }}
                  tabindex="-1"
                >
                  {readingTypography(block.text, props.article.language)}
                </h2>
              </Show>
              <For each={props.photos.slice(1)}>
                {(url, photo) => (
                  <Show
                    when={
                      index() ===
                      Math.floor(((photo() + 1) * blocks().length) / props.photos.length)
                    }
                  >
                    <figure class="biography-photo">
                      <img src={url} alt={props.artist} loading="lazy" />
                      <figcaption>{t("Image du catalogue Aède")}</figcaption>
                    </figure>
                  </Show>
                )}
              </For>
            </>
          )}
        </For>
      </div>
      <WikipediaUnmatchedResources links={reading().unmatched} />
      <ScrollToTop target={() => reader} />
    </article>
  );
}

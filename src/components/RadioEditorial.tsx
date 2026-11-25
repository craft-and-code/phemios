import { IconButton } from "../../packages/ui/IconButton";
import { For, Show, createMemo, createSignal } from "solid-js";
import { createRadioEditorial, type EditorialServices } from "../radio/editorial";
import { locale, t } from "../i18n";
import { wikipediaBlocks } from "../encyclopedia/wikipedia";
import type { Station } from "../radio/directory";
import { SearchField } from "./SearchField";
import { Icon } from "./Icon";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { PageLoader } from "./PageLoader";
import { WikipediaAttribution } from "./WikipediaAttribution";
const titles = new Map<string, string>();
/** Only an unambiguous title or an already chosen identity admits attributed editorial text. */
export function RadioEditorial(props: { station: Station; services: EditorialServices }) {
  const editor = createRadioEditorial(
    () => ({
      uuid: props.station.uuid,
      name: props.station.name,
      language: locale(),
      country: props.station.country,
      countryCode: props.station.countryCode,
    }),
    props.services,
    titles,
    true,
  );
  const [manualKey, setManualKey] = createSignal("");
  const stationKey = () => `${locale()}|${props.station.uuid}`;
  const manual = () => manualKey() === stationKey();
  const paragraphs = createMemo(() => {
    const blocks = wikipediaBlocks(editor.article()?.text ?? "");
    const start = blocks.findIndex((block) => !block.heading);
    if (start < 0) return [];
    const heading = blocks.findIndex((block, index) => index > start && block.heading);
    return blocks.slice(start, heading < 0 ? blocks.length : heading).slice(0, 3);
  });
  const presentation = () => (paragraphs().length ? editor.article() : undefined);
  return (
    <article class="radio-editorial">
      <Show when={presentation()}>
        <header class="radio-editorial-heading">
          <h2>{t("Présentation de la radio")}</h2>
          <IconButton
            type="button"
            class="icon-button quiet"
            label={t("Modifier la présentation de la radio")}
            title={t("Modifier la présentation de la radio")}
            aria-expanded={manual()}
            disabled={editor.busy()}
            onClick={() => setManualKey(manual() ? "" : stationKey())}
            icon={<Icon name="edit" />}
          />
        </header>
      </Show>
      <Show when={editor.busy() && !manual() && !paragraphs().length}>
        <div class="radio-editorial-loading">
          <PageLoader label={t("Chargement de la présentation de la radio…")} />
        </div>
      </Show>
      <Show when={manual() || (!presentation() && !editor.busy())}>
        <Show
          when={manual()}
          fallback={
            <ActionButton type="button" icon="search" onClick={() => setManualKey(stationKey())}>
              {t("Rechercher sur Wikipédia")}
            </ActionButton>
          }
        >
          <div class="radio-editorial-editor">
            <SearchField
              aria-label={t("Rechercher sur Wikipédia")}
              maxlength={200}
              value={editor.query()}
              onInput={(event) => editor.setQuery(event.currentTarget.value)}
              onSearchSubmit={(event) => {
                event.preventDefault();
                void editor.search();
              }}
              submit={{ busy: editor.busy(), disabled: !editor.query().trim() }}
            />
            <Feedback error persistent message={editor.error()} />
            <Show
              when={
                editor.searched() &&
                !editor.busy() &&
                !editor.error() &&
                !editor.hits().length &&
                !editor.selectionMissingText()
              }
            >
              <p class="muted">{t("Aucun résultat.")}</p>
            </Show>
            <Show when={editor.hits().length}>
              <ul class="radio-editorial-results">
                <For each={editor.hits()}>
                  {(hit) => (
                    <li>
                      <button
                        type="button"
                        disabled={editor.busy()}
                        onClick={async () => {
                          if (await editor.select(hit)) setManualKey("");
                        }}
                      >
                        {hit.title}
                      </button>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <Show when={editor.selectionMissingText() && !editor.busy()}>
              <p class="muted">{t("Cet article ne contient pas de présentation lisible.")}</p>
            </Show>
          </div>
        </Show>
      </Show>
      <Show when={presentation()}>
        {(article) => (
          <>
            <For each={paragraphs()}>{(paragraph) => <p>{paragraph.text}</p>}</For>
            <WikipediaAttribution article={article()} label={t("Source : Wikipédia")} />
          </>
        )}
      </Show>
    </article>
  );
}

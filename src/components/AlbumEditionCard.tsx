import { For, Show } from "solid-js";
import { t } from "../i18n";
import type { AlbumEdition } from "../library/album-edition";

import { creditSourceLink } from "../library/track-detail";

/** Display dates at their stored precision and keep sourced first publication distinct. */
export function AlbumEditionCard(props: { edition: AlbumEdition }) {
  const fields = () =>
    [
      {
        label: t("Première parution"),
        value: props.edition.first_release?.date,
        source:
          props.edition.first_release?.source === "musicbrainz"
            ? "MusicBrainz"
            : props.edition.first_release?.source,
      },
      { label: t("Date de cette édition"), value: props.edition.date },
      { label: t("Support de l’édition"), value: props.edition.media },
      { label: t("Numéro de catalogue"), value: props.edition.catalog_number },
      { label: t("Code-barres"), value: props.edition.barcode },
    ].filter((field) => field.value);
  const link = () => creditSourceLink("release", props.edition.release_mbid ?? "");
  return (
    <Show when={fields().length || link()}>
      <section class="album-edition-card">
        <h2>{t("Édition")}</h2>
        <dl>
          <For each={fields()}>
            {(field) => (
              <div>
                <dt>{field.label}</dt>
                <dd>
                  {field.value}
                  <Show when={field.source}>
                    <small>
                      {t("Source :")} {field.source}
                    </small>
                  </Show>
                </dd>
              </div>
            )}
          </For>
        </dl>
        <Show when={link()}>
          {(url) => (
            <a href={url()} target="_blank" rel="noreferrer">
              {t("Voir cette édition sur MusicBrainz")}
            </a>
          )}
        </Show>
      </section>
    </Show>
  );
}

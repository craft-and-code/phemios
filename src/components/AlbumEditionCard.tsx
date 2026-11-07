import { For, Show } from "solid-js";
import { t } from "../i18n";
import { discogsCdOffers, type AlbumEdition } from "../library/album-edition";

import { creditSourceLink } from "../library/track-detail";

function yearOf(date: string | null | undefined) {
  const year = /^(\d{4})(?:-|$)/.exec(date ?? "")?.[1];
  return year && Number(year) > 0 ? Number(year) : undefined;
}

/** Display dates at their stored precision and keep sourced first publication distinct. */
export function AlbumEditionCard(props: {
  edition: AlbumEdition;
  title: string;
  artist: string;
  onYear: (year: number) => void;
}) {
  const release = () => creditSourceLink("release", props.edition.release_mbid ?? "");
  const discogs = () => {
    const barcode = props.edition.barcode?.replace(/[\s-]/g, "");
    return barcode && /^(?:\d{8}|\d{12,14})$/.test(barcode)
      ? `https://www.discogs.com/search/?${new URLSearchParams({ type: "release", barcode, q: props.title })}`
      : undefined;
  };
  const offers = () =>
    props.title.trim()
      ? discogsCdOffers(props.title, props.artist, navigator.languages)
      : undefined;
  const fields = () =>
    [
      {
        label: t("Première parution"),
        value: props.edition.first_release?.date,
        year: yearOf(props.edition.first_release?.date),
        source:
          props.edition.first_release?.source === "musicbrainz"
            ? "MusicBrainz"
            : props.edition.first_release?.source,
      },
      {
        label: t("Date de cette édition"),
        value: props.edition.date,
        year: yearOf(props.edition.date),
      },
      { label: t("Support de l’édition"), value: props.edition.media },
      { label: t("Numéro de catalogue"), value: props.edition.catalog_number },
      {
        id: "barcode",
        label: t("Code-barres"),
        value: props.edition.barcode,
        href: discogs(),
        title: t("Rechercher cette édition sur Discogs"),
      },
    ].filter((field) => field.value);
  return (
    <Show when={fields().length || release()}>
      <section class="album-edition-card">
        <h2>{t("Édition")}</h2>
        <dl>
          <For each={fields()}>
            {(field) => (
              <div classList={{ "album-edition-barcode": field.id === "barcode" }}>
                <dt>{field.label}</dt>
                <dd>
                  <Show when={field.year}>
                    {(year) => (
                      <button
                        type="button"
                        class="metadata-link"
                        onClick={() => props.onYear(year())}
                      >
                        {field.value}
                      </button>
                    )}
                  </Show>
                  <Show when={!field.year && field.href} fallback={!field.year && field.value}>
                    {(href) => (
                      <a
                        class="metadata-link"
                        href={href()}
                        title={field.title}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {field.value}
                      </a>
                    )}
                  </Show>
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
        <Show when={offers() || release()}>
          <div class="album-edition-links">
            <Show when={offers()}>
              <a class="metadata-link" href={offers()} target="_blank" rel="noreferrer">
                {t("Voir les CD en vente sur Discogs")}
              </a>
            </Show>
            <Show when={release()}>
              {(url) => (
                <a
                  class="metadata-link album-edition-source"
                  href={url()}
                  target="_blank"
                  rel="noreferrer"
                >
                  {t("Voir cette édition sur MusicBrainz")}
                </a>
              )}
            </Show>
          </div>
        </Show>
      </section>
    </Show>
  );
}

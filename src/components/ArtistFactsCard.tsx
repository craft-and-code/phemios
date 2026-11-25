import { Show, createSignal, createEffect, on } from "solid-js";
import { t, countryName, locale } from "../i18n";
import { artistDateLabels, artistTypeLabel, type ArtistActivity } from "../library/artist-activity";
import { sourceLink } from "../library/server";
import type { Country } from "../geography/projection";
import { CountryGlobe } from "./CountryGlobe";
import { DownloadButton } from "./DownloadButton";
import { Feedback } from "./Feedback";
import { ArtistActivityView } from "./ArtistActivityView";
/** Attributed facts already retained by Aède, with the shared globe in fixed reading mode. */
export function ArtistFactsCard(props: {
  activity?: ArtistActivity | undefined;
  onExport?: (() => Promise<unknown>) | undefined;
  exportIdentity?: unknown;
  country: string | null;
  countryCode?: string | undefined;
  loadCountries?: (() => Promise<readonly Country[]>) | undefined;
  onCountry?: ((country: string) => void) | undefined;
}) {
  const [exportError, setExportError] = createSignal("");
  createEffect(
    on(
      () => props.exportIdentity,
      () => setExportError(""),
    ),
  );
  const labels = () => artistDateLabels(props.activity?.kind);
  const country = () =>
    countryName(props.countryCode, props.country ?? props.countryCode ?? t("Origine inconnue"));
  const flag = () => {
    const code = props.countryCode?.toUpperCase();
    if (!code || !/^[A-Z]{2}$/.test(code) || code === "ZZ" || code === "XX") return;
    return String.fromCodePoint(...Array.from(code, (letter) => letter.charCodeAt(0) + 127397));
  };
  const website = () =>
    props.activity?.homepage ? sourceLink(props.activity.homepage) : undefined;
  const hasCountry = () => !!(props.countryCode || props.country);
  const hasActivity = () => typeof props.activity?.active === "boolean";
  const hasFacts = () =>
    !!(
      hasActivity() ||
      props.activity?.kind ||
      props.activity?.began ||
      props.activity?.ended ||
      website()
    );
  return (
    <Show when={hasCountry() || hasFacts()}>
      <aside class="artist-facts-card" aria-label={t("Fiche de l’artiste")}>
        <header>
          <div class="artist-facts-heading">
            <h2>{t("Fiche de l’artiste")}</h2>
            <Show when={props.onExport}>
              <DownloadButton
                label={t("Télécharger la fiche de l’artiste en PDF")}
                identity={props.exportIdentity}
                icon="file-download"
                onClick={() => {
                  setExportError("");
                  return props.onExport?.();
                }}
                onError={(failure) =>
                  setExportError(failure instanceof Error ? failure.message : String(failure))
                }
              />
            </Show>
          </div>
          <Show when={hasActivity()}>
            <ArtistActivityView activity={props.activity} />
          </Show>
        </header>
        <Feedback error message={exportError()} onClose={() => setExportError("")} />
        <Show when={hasCountry()}>
          <div class="artist-facts-map">
            <CountryGlobe
              readonly
              focus={props.countryCode ?? props.country ?? undefined}
              artists={[]}
              selected={[props.countryCode ?? props.country]}
              onSelect={() => {}}
              loadCountries={props.loadCountries}
            />
          </div>
        </Show>
        <dl>
          <Show when={hasCountry()}>
            <div>
              <dt>{t("Pays")}</dt>
              <dd class="artist-facts-country">
                <Show when={props.country && props.onCountry} fallback={<span>{country()}</span>}>
                  <button
                    class="metadata-link"
                    onClick={() => props.country && props.onCountry?.(props.country)}
                  >
                    {country()}
                  </button>
                </Show>
                <Show when={flag()}>
                  {(symbol) => (
                    <span class="artist-country-flag" aria-hidden="true">
                      {symbol()}
                    </span>
                  )}
                </Show>
              </dd>
            </div>
          </Show>
          <Show when={props.activity?.kind}>
            <div>
              <dt>{t("Type")}</dt>
              <dd>{artistTypeLabel(props.activity?.kind)}</dd>
            </div>
          </Show>
          <Show when={props.activity?.began}>
            <div>
              <dt>{labels()[0]}</dt>
              <dd>{props.activity?.began}</dd>
            </div>
          </Show>
          <Show when={props.activity?.ended}>
            <div>
              <dt>{labels()[1]}</dt>
              <dd>{props.activity?.ended}</dd>
            </div>
          </Show>
          <Show when={website()}>
            {(url) => (
              <div>
                <dt>{t("Site Internet")}</dt>
                <dd>
                  <a href={url()} target="_blank" rel="noreferrer">
                    {new URL(url()).hostname}
                  </a>
                </dd>
              </div>
            )}
          </Show>
        </dl>
        <Show when={hasFacts() && props.activity}>
          {(activity) => (
            <small class="muted">
              MusicBrainz
              <Show when={activity().fetchedAt}>
                {" · "}
                {new Date(activity().fetchedAt * 1000).toLocaleDateString(locale())}
              </Show>
            </small>
          )}
        </Show>
      </aside>
    </Show>
  );
}

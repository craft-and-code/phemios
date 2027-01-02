import { createUniqueId, For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { numberLabel } from "../library/statistics";
import { Feedback } from "./Feedback";
import { Pagination } from "./Pagination";

export const artworkFamilies = [
  ["logo", "Logos d’artistes", "Logo manquant"],
  ["background", "Arrière-plans d’artistes", "Arrière-plan manquant"],
  ["banner", "Bannières d’artistes", "Bannière manquante"],
  ["portrait", "Photos d’artistes", "Photo manquante"],
] as const;
const categories = [
  ["all", "Tous les visuels"],
  ...artworkFamilies,
  ["labels", "Logos de labels"],
] as const;
export type ArtworkFamily = (typeof artworkFamilies)[number][0];
export type ArtworkCategory = (typeof categories)[number][0];
export type ArtworkPage = {
  kind: Exclude<ArtworkCategory, "labels">;
  artist_count: number;
  missing: Record<ArtworkFamily, number>;
  missing_artists: number;
  items: {
    reference: string;
    name: string;
    missing: ArtworkFamily[];
    logo_searchable?: boolean;
    musicbrainz_id?: string | null;
  }[];
  logo_import_supported?: boolean;
  offset: number;
  limit: number;
};

export function artworkSearchLabel(family: ArtworkFamily) {
  return {
    logo: "Rechercher un logo",
    portrait: "Rechercher une photo",
    banner: "Rechercher une bannière",
    background: "Rechercher un arrière-plan",
  }[family];
}

export function missingArtworkTotal(page: ArtworkPage) {
  return page.kind === "all" ? page.missing_artists : page.missing[page.kind];
}

/** Switch between missing artwork inventories while keeping the category controls in reach of keyboard focus. */
export function ArtistArtworkReport(props: {
  kind: ArtworkCategory;
  page: ArtworkPage | undefined;
  loading: boolean;
  unavailable: boolean;
  error: string;
  refresh: JSX.Element;
  artworkAction?: (row: ArtworkPage["items"][number], family: ArtworkFamily) => JSX.Element;
  artworkPreview?: (row: ArtworkPage["items"][number]) => JSX.Element;
  logoStatus?: string;
  labels: JSX.Element;
  onKind: (kind: ArtworkCategory) => void;
  onPage: (offset: number) => void;
}) {
  const selected = () => categories.find(([key]) => key === props.kind && key !== "labels");
  return (
    <div class="doctor-report-stack">
      <div class="choices doctor-artwork-categories" role="group" aria-label={t("Type de visuel")}>
        <For each={categories}>
          {([key, label]) => (
            <button
              type="button"
              aria-pressed={props.kind === key}
              onClick={() => props.onKind(key)}
            >
              {t(label)}
            </button>
          )}
        </For>
      </div>
      <div hidden={props.kind !== "labels"}>{props.labels}</div>
      <Show when={selected()}>
        {(family) => (
          <section class="doctor-report-card">
            <header class="doctor-report-toolbar">
              <h2>{t(family()[1])}</h2>
              {props.refresh}
            </header>
            <Show when={props.unavailable}>
              <p>{t("Mettez à jour puis redémarrez Aède pour vérifier les visuels d’artistes.")}</p>
            </Show>
            <Show when={props.loading && !props.page}>
              <p role="status">{t("Vérification des visuels…")}</p>
            </Show>
            <p role="status" hidden={!props.logoStatus}>
              {props.logoStatus}
            </p>
            <Feedback error persistent message={props.error} />
            <Show when={props.page?.kind === family()[0] ? props.page : undefined}>
              {(ready) => (
                <>
                  <p class="muted">
                    {t(
                      "Artistes concernés · {0} sur {1}",
                      numberLabel(missingArtworkTotal(ready())),
                      numberLabel(ready().artist_count),
                    )}
                  </p>
                  <Show when={props.kind === "all"}>
                    <p class="muted">
                      {t(
                        "Choisissez un type de visuel pour en rechercher ou en importer un. Les albums sans pochette figurent dans l’état de la bibliothèque.",
                      )}{" "}
                      <a href="#/doctor/health">
                        {t("Voir le rapport sur l’état de la bibliothèque")}
                      </a>
                    </p>
                  </Show>
                  <Show
                    when={ready().items.length}
                    fallback={<p>{t("Aucun visuel manquant dans cette catégorie.")}</p>}
                  >
                    <ul class="doctor-artwork-list">
                      <For each={ready().items}>
                        {(row) => {
                          const missing = createUniqueId();
                          return (
                            <li>
                              <div class="doctor-artwork-name">
                                <a
                                  class="metadata-link"
                                  href={`#/artist/${encodeURIComponent(row.reference)}`}
                                  aria-describedby={props.kind === "all" ? missing : undefined}
                                >
                                  {row.name}
                                </a>
                                <Show when={row.musicbrainz_id !== undefined}>
                                  <small class="doctor-artwork-identity">
                                    <Show
                                      when={row.musicbrainz_id}
                                      fallback={
                                        <>
                                          {t(
                                            "ID MusicBrainz absent : la recherche de logo n’est pas possible.",
                                          )}{" "}
                                          <a href="#/settings/services">
                                            {t("Vérifier les correspondances")}
                                          </a>
                                        </>
                                      }
                                    >
                                      {(id) => (
                                        <>
                                          MusicBrainz ·{" "}
                                          <a
                                            href={`https://musicbrainz.org/artist/${encodeURIComponent(id())}`}
                                            target="_blank"
                                            rel="noopener noreferrer"
                                          >
                                            {id()}
                                          </a>
                                        </>
                                      )}
                                    </Show>
                                  </small>
                                </Show>
                                {props.artworkPreview?.(row)}
                              </div>
                              <Show
                                when={props.kind === "all"}
                                fallback={
                                  props.kind !== "labels" && props.kind !== "all"
                                    ? props.artworkAction?.(row, props.kind)
                                    : undefined
                                }
                              >
                                <small class="muted" id={missing}>
                                  {artworkFamilies
                                    .filter(([key]) => row.missing.includes(key))
                                    .map(([, , label]) => t(label))
                                    .join(" · ")}
                                </small>
                              </Show>
                            </li>
                          );
                        }}
                      </For>
                    </ul>
                  </Show>
                  <Show when={ready().offset || missingArtworkTotal(ready()) > ready().limit}>
                    <Pagination
                      offset={ready().offset}
                      size={ready().limit}
                      count={ready().items.length}
                      total={missingArtworkTotal(ready())}
                      busy={props.loading}
                      onOffset={props.onPage}
                    />
                  </Show>
                </>
              )}
            </Show>
          </section>
        )}
      </Show>
    </div>
  );
}

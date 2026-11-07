import { Icon } from "../components/Icon";
import { TrackAnalysisActions } from "../components/TrackAnalysisActions";
import { RelationsEntry } from "../components/RelationsEntry";
import { musicEntityLink } from "../library/music-entity";
import { TrackVersionsView } from "../components/CatalogueRelations";
import { CreditEnrichment } from "../components/CreditEnrichment";
import { CatalogueProvenance, TrackIdentification } from "../components/CatalogueEvidence";
import { TrackCreditsView } from "../components/TrackCreditsView";
import { DsdSourceFacts } from "../components/DsdSourceFacts";
import { Feedback } from "../components/Feedback";
import { createCatalogDetail } from "../library/catalog-detail";
import { referenceSource } from "../library/sources";
import { CoverPlay } from "../components/CoverPlay";
import { PageLoader } from "../components/PageLoader";
import { TrackMetadataValue } from "../components/TrackMetadataValue";
import type { MetadataBrowse } from "../library/track-metadata-links";
import { SourceBadge } from "../components/SourceBadge";
import { locale } from "../i18n";
import { t } from "../i18n";
import { For, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { parseTrackDetail } from "../library/track-detail";
import { Artwork } from "../components/Artwork";
import { AnnotationPanel } from "../components/AnnotationPanel";
import { fileSize, trackDuration } from "../library/detail-format";
import { TrackResults } from "../components/TrackResults";
import { albumTracks, hasMultipleDiscs } from "../library/album-tracks";
/** Track facts, credits, annotations and retained results share the catalog detail conventions. */
export function TrackPage(props: {
  reference: string;
  onBrowse: (target: MetadataBrowse) => void;
}) {
  const library = useLibrary();
  const detailRead = createCatalogDetail(
    () => props.reference,
    () => library.sessionFor(props.reference),
    async (ref, owner) =>
      parseTrackDetail(
        await requestAede("/api/v1/track", { ref }, "GET", null, referenceSource(ref), owner),
        ref,
      ),
  );
  const detail = detailRead.current;
  const album = () => library.albums().find((a) => a.reference === detail()?.release);
  const siblingRead = createCatalogDetail(
    () => detail()?.release,
    () => library.sessionFor(props.reference),
    (reference, owner, admission) => albumTracks(reference, { owner, current: admission.current }),
  );
  const siblings = siblingRead.current;
  const position = () =>
    siblings()?.findIndex((track) => track.reference === props.reference) ?? -1;
  const format = (v: number | null, unit: string) =>
    v === null ? t("Non renseigné") : `${v.toLocaleString(locale())} ${unit}`;
  return (
    <article class="page track-page">
      <Show when={!library.sessionFor(props.reference)}>
        <p class="notice">{t("Connectez Aède pour consulter ce titre.")}</p>
      </Show>
      <Show when={detailRead.loading() && !detail()}>
        <PageLoader label={t("Chargement du titre…")} />
      </Show>
      <Show when={detailRead.error()}>
        <Feedback error persistent message={String(detailRead.error())} />
      </Show>
      <Show when={!detailRead.error() && detail()}>
        {(row) => (
          <>
            <div class="album-hero">
              <Show when={album()}>
                {(a) => (
                  <div class="detail-cover-actions">
                    <a href={`#/album/${encodeURIComponent(a().reference)}`}>
                      <Artwork album={a()} />
                    </a>
                    <CoverPlay
                      listenLaterReference={props.reference}
                      reference={a().reference}
                      title={a().title}
                      label={t("Lire l’album à partir de ce titre")}
                      disabled={
                        siblingRead.loading() ||
                        !!siblingRead.error() ||
                        !siblings()?.some((track) => track.reference === props.reference)
                      }
                      onPlay={() =>
                        library.player.start(
                          siblings() ?? [],
                          a(),
                          library.artists().find((artist) => artist.reference === a().artist)
                            ?.name ?? t("Artistes divers"),
                          (siblings() ?? []).findIndex(
                            (track) => track.reference === props.reference,
                          ),
                        )
                      }
                    />
                  </div>
                )}
              </Show>
              <div class="detail-hero-text track-hero-text">
                <div class="track-hero-summary">
                  <p class="eyebrow">{t("PISTE")}</p>
                  <div class="detail-title">
                    <h1>{row().title}</h1>
                    <SourceBadge reference={props.reference} />
                  </div>
                  <Show when={album()} fallback={<p>{t("Sans album")}</p>}>
                    {(a) => (
                      <p>
                        <a href={`#/album/${encodeURIComponent(a().reference)}`}>{a().title}</a>{" "}
                        <Show when={hasMultipleDiscs(siblings() ?? [])}>
                          {t("· CD")} {row().disc_no ?? "?"}{" "}
                        </Show>
                        {t("· Piste")} {row().track_no ?? "?"}
                      </p>
                    )}
                  </Show>
                  <Show when={siblingRead.error()}>
                    <small role="alert">
                      {t("Pistes indisponibles :")} {String(siblingRead.error())}
                    </small>
                  </Show>
                  <div class="track-navigation">
                    <CoverPlay
                      detail
                      append="badge"
                      reference={props.reference}
                      title={row().title}
                      label={t("Lire uniquement ce titre")}
                    />
                    <Show when={position() >= 0 && (siblings()?.length ?? 0) > 1}>
                      <For
                        each={[
                          { step: -1, icon: "previous", label: "Piste précédente" },
                          { step: 1, icon: "next", label: "Piste suivante" },
                        ]}
                      >
                        {(direction) => (
                          <Show
                            when={siblings()?.[position() + direction.step]}
                            fallback={
                              <button
                                type="button"
                                class="icon-button quiet"
                                aria-label={t(direction.label)}
                                disabled
                              >
                                <Icon name={direction.icon} />
                              </button>
                            }
                          >
                            {(track) => (
                              <a
                                class="icon-button quiet"
                                href={musicEntityLink(track().reference)}
                                aria-label={t(direction.label)}
                                title={track().title}
                              >
                                <Icon name={direction.icon} />
                              </a>
                            )}
                          </Show>
                        )}
                      </For>
                    </Show>
                  </div>
                </div>
                <div class="track-detail-links">
                  <RelationsEntry reference={props.reference} />
                  <Show when={row().recording}>
                    {(ref) => (
                      <a
                        class="metadata-link"
                        href={`${musicEntityLink(ref())}?${new URLSearchParams({ track: props.reference })}`}
                      >
                        {t("Ouvrir la fiche Enregistrement")}
                      </a>
                    )}
                  </Show>
                </div>
              </div>
            </div>
            <AnnotationPanel reference={props.reference} kind="track" />
            <section class="track-file-details">
              <h2>{t("Fichier et format")}</h2>
              <dl class="track-facts">
                <div>
                  <dt>{t("Codec / conteneur")}</dt>
                  <dd>
                    {row().properties.codec} / {row().properties.container}
                  </dd>
                </div>
                <div>
                  <dt>{t("Durée")}</dt>
                  <dd>{trackDuration(row().duration_ms)}</dd>
                </div>
                <div>
                  <dt>{t("Fréquence")}</dt>
                  <dd>{format(row().properties.sample_rate, "Hz")}</dd>
                </div>
                <div>
                  <dt>{t("Profondeur de bits")}</dt>
                  <dd>{format(row().properties.bit_depth, "bits")}</dd>
                </div>
                <div>
                  <dt>{t("Canaux")}</dt>
                  <dd>{format(row().properties.channels, "")}</dd>
                </div>
                <div>
                  <dt>{t("Débit")}</dt>
                  <dd>{format(row().properties.bitrate_kbps, "kbit/s")}</dd>
                </div>
                <div>
                  <dt>{t("Taille")}</dt>
                  <dd>{fileSize(row().size)}</dd>
                </div>
              </dl>
              <DsdSourceFacts properties={row().properties} />
              <Show when={row().path}>
                <p class="track-path">{row().path}</p>
              </Show>
            </section>
            <section>
              <h2>{t("Lecture et résultats enregistrés")}</h2>
              <ol class="track-list">
                <TrackResults
                  track={row()}
                  expanded
                  missingAnalysis={() => (
                    <TrackAnalysisActions
                      reference={props.reference}
                      onSaved={() => void detailRead.refetchAfterWrite()}
                    />
                  )}
                  number={row().track_no ?? 1}
                  onPlay={() => void library.player.startReference(props.reference)}
                />
              </ol>
            </section>
            <Show
              when={Object.values(row().tags).some((values) =>
                values.some((value) => value.trim()),
              )}
            >
              <section class="track-file-details">
                <h2>{t("Étiquettes du fichier")}</h2>
                <dl class="file-tags">
                  <For
                    each={Object.entries(row().tags).filter(([, values]) =>
                      values.some((value) => value.trim()),
                    )}
                  >
                    {([key, values]) => (
                      <div>
                        <dt>{key}</dt>
                        <dd>
                          <For each={values.filter((value) => value.trim())}>
                            {(value, index) => (
                              <>
                                <Show when={index()}> · </Show>
                                <TrackMetadataValue
                                  field={key}
                                  value={value}
                                  detail={row()}
                                  onBrowse={props.onBrowse}
                                />
                              </>
                            )}
                          </For>
                        </dd>
                      </div>
                    )}
                  </For>
                </dl>
              </section>
            </Show>
            <Show
              when={!row().recording && (row().credits.length || row().external_credits?.length)}
            >
              <section>
                <h2>{t("Crédits")}</h2>
                <CreditEnrichment
                  reference={props.reference}
                  disabled={row().credit_status === "unidentified"}
                  onSettled={() => void detailRead.refetch()}
                />
                <TrackCreditsView
                  credits={row().credits}
                  externalCredits={row().external_credits}
                  creditStatus={row().credit_status}
                />
              </section>
            </Show>
            <Show when={row().track_versions}>
              {(versions) => <TrackVersionsView versions={versions()} />}
            </Show>
            <Show when={row().acoustic_identity}>
              {(identity) => <TrackIdentification identity={identity()} />}
            </Show>
            <CatalogueProvenance reference={props.reference} />
          </>
        )}
      </Show>
    </article>
  );
}

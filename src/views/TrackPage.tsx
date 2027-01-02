import { isFilm, missingAlbumArtist } from "../library/album-credit";
import { AlbumFormatBadges } from "../components/AlbumFormatBadges";
import { TrackAuthenticityBadges } from "../components/TrackAuthenticityBadges";
import { shortcutTargetIsEditing } from "../navigation/shortcut-target";
import { TrackPosition } from "../components/TrackPosition";
import { TrackAnalysisActions } from "../components/TrackAnalysisActions";
import { TrackHero } from "../components/TrackHero";
import { ListenLaterButton } from "../components/ListenLaterButton";
import { CatalogueDisclosureGroup } from "../components/CatalogueDisclosure";
import { TrackDiscovery } from "../components/TrackDiscovery";
import { RelationsEntry } from "../components/RelationsEntry";
import { musicEntityLink } from "../library/music-entity";
import { TrackVersionsView } from "../components/CatalogueRelations";
import { CreditEnrichment } from "../components/CreditEnrichment";
import { CatalogueProvenance, TrackIdentification } from "../components/CatalogueEvidence";
import { TrackCreditsView } from "../components/TrackCreditsView";
import { TrackFileAction } from "../components/TrackFileAction";
import { DsdSourceFacts } from "../components/DsdSourceFacts";
import { Feedback } from "../components/Feedback";
import { createCatalogueEntity } from "../library/demand-catalogue";
import { createCatalogDetail } from "../library/catalog-detail";
import { referenceSource } from "../library/sources";
import { CoverPlay } from "../components/CoverPlay";
import { PageLoader } from "../components/PageLoader";
import { TrackMetadataValue } from "../components/TrackMetadataValue";
import type { MetadataBrowse } from "../library/track-metadata-links";
import { SourceBadge } from "../components/SourceBadge";
import { locale } from "../i18n";
import { t } from "../i18n";
import { createMemo, For, onCleanup, onMount, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { parseTrackDetail, trackMainArtists } from "../library/track-detail";
import { Artwork } from "../components/Artwork";
import { AnnotationPanel } from "../components/AnnotationPanel";
import { fileSize, trackDuration } from "../library/detail-format";
import { FilmChaptersEditor } from "./FilmChaptersEditor";
import { TrackResults } from "../components/TrackResults";
import { albumTracks, hasMultipleDiscs } from "../library/album-tracks";
/** Track facts, credits, annotations and retained results share the catalog detail conventions. */
export function TrackPage(props: {
  reference: string;
  discover?: boolean | undefined;
  onBrowse: (target: MetadataBrowse) => void;
  onNavigate: (hash: string) => void;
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
  const albumRead = createCatalogueEntity("albums", () => detail()?.release ?? undefined);
  const album = albumRead.current;
  const albumArtist = createCatalogueEntity("artists", () => album()?.artist ?? undefined).current;
  const artists = createMemo(() => trackMainArtists(detail()?.credits ?? [], albumArtist()));
  const siblingRead = createCatalogDetail(
    () => detail()?.release,
    () => library.sessionFor(props.reference),
    (reference, owner, admission) => albumTracks(reference, { owner, current: admission.current }),
  );
  const siblings = siblingRead.current;
  const position = createMemo(
    () => siblings()?.findIndex((track) => track.reference === props.reference) ?? -1,
  );
  const neighbor = (step: -1 | 1) =>
    position() >= 0 ? siblings()?.[position() + step] : undefined;
  onMount(() => {
    function move(event: KeyboardEvent) {
      if (
        (event.key !== "ArrowLeft" && event.key !== "ArrowRight") ||
        event.defaultPrevented ||
        event.repeat ||
        event.isComposing ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.shiftKey ||
        shortcutTargetIsEditing(event, event.target instanceof Element ? event.target : null) ||
        document.querySelector("dialog[open]")
      )
        return;
      const target = neighbor(event.key === "ArrowLeft" ? -1 : 1);
      if (!target) return;
      event.preventDefault();
      props.onNavigate(musicEntityLink(target.reference));
    }
    window.addEventListener("keydown", move);
    onCleanup(() => window.removeEventListener("keydown", move));
  });
  const format = (v: number | null, unit: string) =>
    v === null ? t("Non renseigné") : `${v.toLocaleString(locale())} ${unit}`;
  return (
    <article class="page track-page">
      <Show when={!library.sessionFor(props.reference)}>
        <p class="notice">{t("Connectez Aède pour consulter cette piste.")}</p>
      </Show>
      <Show when={detailRead.loading() && !detail()}>
        <PageLoader label={t("Chargement de la piste…")} />
      </Show>
      <Show when={detailRead.error()}>
        <Feedback error persistent message={String(detailRead.error())} />
      </Show>
      <Show when={!detailRead.error() && detail()}>
        {(row) => (
          <>
            <TrackHero
              title={row().title}
              cover={
                <Show when={album()}>
                  {(a) => (
                    <div class="detail-cover-actions">
                      <a href={`#/album/${encodeURIComponent(a().reference)}`}>
                        <Artwork album={a()} priority />
                      </a>
                      <ListenLaterButton reference={props.reference} title={row().title} />
                      <CoverPlay
                        bookmark={false}
                        reference={a().reference}
                        title={a().title}
                        label={t("Lire l’album à partir de cette piste")}
                        disabled={
                          siblingRead.loading() ||
                          !!siblingRead.error() ||
                          !siblings()?.some((track) => track.reference === props.reference)
                        }
                        onPlay={() =>
                          library.player.start(
                            siblings() ?? [],
                            a(),
                            albumArtist()?.name ?? missingAlbumArtist(a()),
                            (siblings() ?? []).findIndex(
                              (track) => track.reference === props.reference,
                            ),
                          )
                        }
                      />
                    </div>
                  )}
                </Show>
              }
              actions={
                <>
                  <RelationsEntry reference={props.reference} buttonStyle />
                  <TrackFileAction reference={props.reference} />
                  <TrackDiscovery
                    reference={props.reference}
                    title={row().title}
                    release={row().release}
                    requested={props.discover}
                    subtitle={[
                      artists()
                        .map(({ name }) => name)
                        .join(", "),
                      album()?.title,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  />
                  <Show when={row().recording}>
                    {(ref) => (
                      <a
                        class="phemios-button"
                        href={`${musicEntityLink(ref())}?${new URLSearchParams({ track: props.reference })}`}
                      >
                        {t("Ouvrir la fiche Enregistrement")}
                      </a>
                    )}
                  </Show>
                </>
              }
            >
              <Show when={artists().length}>
                <p class="album-edition-line">
                  <For each={artists()}>
                    {(artist, index) => (
                      <>
                        <Show when={index()}> · </Show>
                        <a class="album-artist-link" href={musicEntityLink(artist.reference)}>
                          {artist.name}
                        </a>
                      </>
                    )}
                  </For>
                </p>
              </Show>
              <Feedback error message={albumRead.error()} />
              <Show
                when={album()}
                fallback={
                  <div class="track-position album-edition-line">
                    <Show when={row().release === null}>
                      <span>{t("Sans album")}</span>
                    </Show>
                    <span class="track-metadata-badges">
                      <AlbumFormatBadges formats={[row().properties]}>
                        <TrackAuthenticityBadges analyses={row().analyses} />
                      </AlbumFormatBadges>
                      <SourceBadge reference={props.reference} />
                    </span>
                  </div>
                }
              >
                {(a) => (
                  <TrackPosition
                    album={a()}
                    track={row().track_no}
                    disc={hasMultipleDiscs(siblings() ?? []) ? row().disc_no : undefined}
                    previous={neighbor(-1)}
                    next={neighbor(1)}
                  >
                    <span class="track-metadata-badges">
                      <AlbumFormatBadges formats={[row().properties]}>
                        <TrackAuthenticityBadges analyses={row().analyses} />
                      </AlbumFormatBadges>
                      <SourceBadge reference={props.reference} />
                    </span>
                  </TrackPosition>
                )}
              </Show>
              <Show when={siblingRead.error()}>
                <Feedback
                  error
                  message={`${t("Pistes indisponibles :")} ${String(siblingRead.error())}`}
                />
              </Show>
              <CoverPlay
                detail
                append="badge"
                reference={props.reference}
                title={row().title}
                label={t("Lire uniquement cette piste")}
              />
            </TrackHero>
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
                <Show when={row().audio_features?.tempo_bpm != null}>
                  <div>
                    <dt>{t("Tempo estimé")}</dt>
                    <dd>
                      {row().audio_features!.tempo_bpm!.toLocaleString(undefined, {
                        maximumFractionDigits: 1,
                      })}{" "}
                      BPM
                    </dd>
                  </div>
                </Show>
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
            <Show when={isFilm([row().properties])}>
              <FilmChaptersEditor reference={props.reference} />
            </Show>
            <CatalogueProvenance
              reference={props.reference}
              wrap={(_hasProvenance, panel) => (
                <CatalogueDisclosureGroup>
                  <Show when={row().track_versions}>
                    {(versions) => <TrackVersionsView versions={versions()} />}
                  </Show>
                  <Show when={row().acoustic_identity}>
                    {(identity) => <TrackIdentification identity={identity()} />}
                  </Show>
                  {panel}
                </CatalogueDisclosureGroup>
              )}
            />
          </>
        )}
      </Show>
    </article>
  );
}

import { DiscNamesEditor } from "./DiscNamesEditor";
import { FilmChaptersEditor } from "./FilmChaptersEditor";
import {
  discLabel,
  hasProgrammes,
  isDisc,
  isFilm,
  missingAlbumArtist,
} from "../library/album-credit";
import { AlbumPreferredEdition } from "../components/AlbumPreferredEdition";
import { AlbumDspIndicator } from "../components/AlbumDspIndicator";
import { AlbumEac } from "./AlbumEac";
import { CreditEditor } from "./CreditEditor";
import { DetailTitle } from "../components/DetailTitle";
import { AlbumEditionDetails } from "../components/AlbumEditionDetails";
import { AlbumFormatBadges } from "../components/AlbumFormatBadges";
import { AlbumIdentityLine } from "../components/AlbumIdentityLine";
import { AlbumTrackTotals } from "../components/AlbumTrackTotals";
import { AlbumDiscFilter } from "../components/AlbumDiscFilter";
import { readPlaybackReference } from "../library/album-visibility";
import { ListenLaterButton } from "../components/ListenLaterButton";
import { referenceSource } from "../library/sources";
import { supportsAlbumVisibility } from "../library/album-visibility";
import { AlbumTrackVisibility } from "../components/AlbumTrackVisibility";
import { createCatalogueEntity } from "../library/demand-catalogue";
import { createCatalogDetail } from "../library/catalog-detail";
import { Icon } from "../components/Icon";
import { AlbumBookletActions } from "./AlbumBookletActions";
import { AlbumVideos } from "./AlbumVideos";
import { QueueLyrics } from "../components/QueueLyrics";
import { createAlbumIntegrity, integrityPath } from "../library/album-integrity";
import { CoverPlay } from "../components/CoverPlay";
import { AlbumIntegrity } from "../components/AlbumIntegrity";
import { Feedback } from "../components/Feedback";
import { PageLoader } from "../components/PageLoader";
import { AlbumMetadata } from "../components/AlbumMetadata";
import { SourceBadge } from "../components/SourceBadge";
import { t } from "../i18n";
import { AnnotationPanel } from "../components/AnnotationPanel";
import { createEffect, createMemo, createSignal, For, on, Show } from "solid-js";
import { TrackResults } from "../components/TrackResults";
import { AnalysisDownload } from "../components/AnalysisDownload";
import { SaveAnalysisImport } from "../components/SaveAnalysisImport";
import { CoverPreview } from "../components/CoverPreview";
import { CatalogueProvenance } from "../components/CatalogueEvidence";
import { Artwork } from "../components/Artwork";
import { JobControls } from "../components/JobControls";
import { M3UExport } from "../components/M3UExport";
import { useLibrary } from "../library/context";
import { isNative } from "../platform/desktop";
import { readAlbumDetail } from "../library/album-metadata";
import { albumTrackDetails, discGroups } from "../library/album-tracks";
import type { Album } from "../library/types";
/** Read/edit current-account annotations; save failure never discards the draft. */
export function AlbumPage(props: {
  album: Album;
  contribute?: boolean | undefined;
  onYear: (year: number) => void;
  onEdition: (reference: string) => void;
  onGenres: (genres: readonly string[]) => void;
  onCountry: (country: string) => void;
}) {
  const library = useLibrary();
  const [enlarged, setEnlarged] = createSignal(false);
  const canOpenCover = () => library.demo || !!library.image(props.album.reference, "cover");
  library.applicationControls.register("open_artwork", (_, { owner, source }) => {
    if (
      library.sessionFor(props.album.reference) !== owner ||
      referenceSource(props.album.reference) !== source
    )
      throw Error("Phémios account changed");
    if (!canOpenCover()) throw Error("No album cover is available");
    setEnlarged(true);
    return { opened: "album_cover" };
  });
  const [m3uStatus, setM3uStatus] = createSignal({ message: "", failed: false });
  const artist = createCatalogueEntity("artists", () => props.album.artist ?? undefined).current;
  const albumRead = createCatalogDetail(
    () => props.album.reference,
    () => library.sessionFor(props.album.reference),
    readAlbumDetail,
  );
  const trackRead = createCatalogDetail(
    () => props.album.reference,
    () => library.sessionFor(props.album.reference),
    (reference, owner, admission) =>
      albumTrackDetails(reference, { owner, current: admission.current }),
  );
  const visibilityRead = createCatalogDetail(
    () => props.album.reference,
    () => library.sessionFor(props.album.reference),
    (reference, owner) => supportsAlbumVisibility(reference, owner),
  );
  const tracks = () => trackRead.current()?.tracks;
  const loadingTracks = () => trackRead.loading() && !tracks();
  const analysisScope = createMemo(() => ({
    reference: props.album.reference,
    owner: library.sessionFor(props.album.reference),
  }));
  const [analysisStatus, setAnalysisStatus] = createSignal({
    scope: analysisScope(),
    message: "",
    failed: false,
  });
  const reportStatus = (message: string, failed: boolean) =>
    setAnalysisStatus({ scope: analysisScope(), message, failed });
  const lyrics = library.albumLyrics;
  createEffect(() => {
    const rows = tracks();
    if (rows) lyrics.select(props.album.reference, rows);
  });
  const integrity = createAlbumIntegrity({
    release: () => props.album.reference,
    session: () => library.sessionFor(props.album.reference),
    paths: () => (tracks() ?? []).map((track) => integrityPath(track.reference) ?? ""),
    jobs: library.tasks.jobs,
    revision: () => library.publicSnapshot(referenceSource(props.album.reference)),
    start: (release, skipFiles) => library.tasks.start("check", release, true, skipFiles),
    cancel: (id, source) => library.tasks.cancel(id, source),
  });
  const programmes = () => hasProgrammes(props.album.audioFormats);
  const discs = createMemo(() => discGroups(tracks() ?? []));
  const [discSelection, setSelectedDisc] = createSignal<number | null | undefined>();
  const selectedDisc = () =>
    discs().length > 1 && discs().some(({ disc }) => disc === discSelection())
      ? discSelection()
      : undefined;
  createEffect(
    on([() => props.album.reference, () => library.sessionFor(props.album.reference)], () =>
      setSelectedDisc(undefined),
    ),
  );
  const visibleDiscs = () =>
    discs().filter((disc) => selectedDisc() === undefined || disc.disc === selectedDisc());
  async function playDisc(disc: number | null, explicit?: string) {
    const reference = props.album.reference;
    const owner = library.sessionFor(reference);
    if (!owner) return;
    await library.player
      .readSelection(
        (admitted) =>
          readPlaybackReference(
            reference,
            owner,
            () =>
              admitted() &&
              props.album.reference === reference &&
              library.sessionFor(reference) === owner,
            explicit,
            disc,
          ),
        referenceSource(reference),
        explicit,
      )
      .catch(() => {}); // The shared player retains the actionable error.
  }
  const completed = () => library.tasks.jobs().filter((job) => job.status === "completed").length;
  let lastCompleted = completed();
  createEffect(() => {
    const count = completed();
    if (count > lastCompleted) {
      lastCompleted = count;
      void trackRead.refetch();
    }
  });
  return (
    <article class="page album-page">
      <div class="album-hero">
        <div class="detail-cover-actions">
          <button
            class="cover-open"
            aria-label={t("Agrandir la pochette de {0}", props.album.title)}
            disabled={!canOpenCover()}
            onClick={(event) => {
              event.currentTarget.focus();
              setEnlarged(true);
            }}
          >
            <Artwork album={props.album} priority />
          </button>
        </div>
        <Show when={enlarged()}>
          <CoverPreview album={props.album} onClose={() => setEnlarged(false)} />
        </Show>
        <div class="detail-hero-text">
          <div class="album-eyebrow-row">
            <p class="eyebrow">{props.album.compilation ? "COMPILATION" : "ALBUM"}</p>
            <ListenLaterButton
              reference={props.album.reference}
              title={props.album.title}
              placement="header"
            />
          </div>
          <DetailTitle title={props.album.title} />
          <AlbumIdentityLine
            artist={artist()}
            missingArtist={
              props.album.artist === null ? missingAlbumArtist(props.album) : undefined
            }
            year={props.album.year}
            onYear={props.onYear}
          >
            <AlbumFormatBadges formats={props.album.audioFormats} />
            <SourceBadge reference={props.album.reference} />
            <AlbumDspIndicator reference={props.album.reference} />
          </AlbumIdentityLine>
          <AlbumMetadata
            album={props.album}
            artist={artist()}
            detail={albumRead.current()}
            detailLoading={albumRead.loading()}
            detailError={albumRead.error()}
            onGenres={props.onGenres}
            onCountry={props.onCountry}
          />
          <div class="album-primary-actions">
            <CoverPlay
              detail
              append="badge"
              reference={props.album.reference}
              title={props.album.title}
              label={t("Lire l’album")}
            />
            <AlbumBookletActions reference={props.album.reference} />
          </div>
        </div>
      </div>
      <AnnotationPanel reference={props.album.reference} kind="album" />
      <AlbumEditionDetails
        editionActions={
          <AlbumPreferredEdition reference={props.album.reference} onOpen={props.onEdition} />
        }
        reference={props.album.reference}
        detail={albumRead.current()}
        contribute={props.contribute}
        title={props.album.title}
        artist={artist()?.name ?? ""}
        onYear={props.onYear}
      />
      <section class="album-tracks">
        <div class="section-heading">
          <div class="album-track-summary">
            <h2>{t("Pistes")}</h2>
            <AlbumTrackTotals
              tracks={loadingTracks() || trackRead.error() ? undefined : tracks()}
              storage={trackRead.current()?.storage}
              discs={discs()}
              disc={selectedDisc()}
              programmes={programmes()}
              excluded={(reference) => library.annotations[reference]?.album_hidden === true}
            />
          </div>
          <div class="detail-export-actions">
            <AlbumIntegrity
              busy={integrity.busy()}
              cancellable={integrity.canCancel()}
              enabled={integrity.enabled() && !loadingTracks() && !trackRead.error()}
              onStart={() => void integrity.start()}
              onCancel={() => void integrity.cancel()}
            />
            <Show
              when={lyrics.target() === props.album.reference}
              fallback={
                <button
                  class="icon-button quiet"
                  disabled
                  title={
                    lyrics.controller.busy()
                      ? t("Un téléchargement de paroles d’album est déjà en cours.")
                      : t("Télécharger les paroles de l’album")
                  }
                  aria-label={t("Télécharger les paroles de l’album")}
                >
                  <Icon name="lyrics-download" />
                </button>
              }
            >
              <QueueLyrics
                controller={lyrics.controller}
                tracks={tracks() ?? []}
                label={t("Télécharger les paroles de l’album")}
              />
            </Show>
            <M3UExport
              release={props.album.reference}
              title={props.album.title}
              onStatus={(message, failed) => setM3uStatus({ message, failed })}
            />
          </div>
        </div>
        <Show when={discs().length > 1 && !loadingTracks() && !trackRead.error()}>
          <AlbumDiscFilter
            discs={discs()}
            value={selectedDisc()}
            programmes={programmes()}
            onChange={setSelectedDisc}
            disabled={library.player.busy() || !library.player.canStart(props.album.reference)}
            onPlay={(disc) => void playDisc(disc)}
          />
        </Show>
        <Feedback error persistent message={integrity.error()} />
        <Feedback error persistent message={visibilityRead.error()} />
        <Feedback
          message={m3uStatus().message}
          error={m3uStatus().failed}
          onClose={() => setM3uStatus({ message: "", failed: false })}
        />
        <Show when={trackRead.error()}>
          <Feedback error persistent message={String(trackRead.error())} />
        </Show>
        <Show when={loadingTracks()}>
          <PageLoader inline label={t("Chargement des pistes…")} />
        </Show>
        <Show when={!library.sessionFor(props.album.reference)}>
          <p class="muted">{t("Connectez Aède pour consulter les pistes.")}</p>
        </Show>
        <Show when={tracks() && !loadingTracks() && !tracks()?.length}>
          <p class="muted">{t("Aucune piste dans cet album.")}</p>
        </Show>
        <For each={visibleDiscs()}>
          {(disc) => (
            <section class="album-disc">
              <Show when={discs().length > 1}>
                <h3>{discLabel(disc.disc, programmes())}</h3>
              </Show>
              <ol class="track-list">
                <For each={disc.tracks}>
                  {(row) => (
                    <TrackResults
                      track={row.track}
                      number={row.number}
                      albumHidden={library.annotations[row.track.reference]?.album_hidden === true}
                      albumVisibility={
                        <AlbumTrackVisibility
                          reference={row.track.reference}
                          title={row.track.title}
                          supported={visibilityRead.current() === true}
                        />
                      }
                      integrity={integrity.result(integrityPath(row.track.reference))}
                      onPlay={() =>
                        selectedDisc() !== undefined
                          ? void playDisc(selectedDisc()!, row.track.reference)
                          : void library.player.start(
                              tracks() ?? [],
                              props.album,
                              artist()?.name ?? missingAlbumArtist(props.album),
                              row.index,
                            )
                      }
                    />
                  )}
                </For>
              </ol>
            </section>
          )}
        </For>
        <AlbumVideos album={props.album} audioCount={tracks()?.length ?? props.album.trackCount} />
      </section>
      <section class="album-analysis-jobs">
        <div class="section-heading">
          <h2>{t("Analyse de l’album")}</h2>
          <div class="detail-export-actions">
            <AnalysisDownload
              reference={props.album.reference}
              album
              available={!!tracks()?.length && tracks()!.every((track) => track.analysis_available)}
              onStatus={reportStatus}
            />
          </div>
        </div>
        <JobControls
          release={props.album.reference}
          reportImport={
            <Show
              when={
                isNative() && analysisScope().owner?.account.role === "admin" && analysisScope()
              }
              keyed
            >
              {(scope) => (
                <SaveAnalysisImport
                  source={referenceSource(scope.reference)}
                  owner={scope.owner!}
                  archiveFor={scope.reference}
                  disabled={
                    !tracks() ||
                    (!!tracks()?.length &&
                      tracks()!.every((track) => track.analysis_current === true))
                  }
                  current={() => analysisScope() === scope}
                  onStatus={reportStatus}
                  onSaved={() => void trackRead.refetchAfterWrite()}
                />
              )}
            </Show>
          }
          coverage={
            tracks()
              ? {
                  tracks: tracks()!.length,
                  current: tracks()!.filter((track) => track.analysis_available).length,
                  spectra: tracks()!.filter((track) => track.spectrum_available).length,
                }
              : undefined
          }
        />
        <Feedback
          message={analysisStatus().scope === analysisScope() ? analysisStatus().message : ""}
          error={analysisStatus().failed}
          onClose={() => reportStatus("", false)}
        />
      </section>
      <div class="catalogue-maintenance">
        <AlbumEac reference={props.album.reference} />
        <Show when={isDisc(props.album.audioFormats)}>
          <DiscNamesEditor reference={props.album.reference} />
        </Show>
        <Show when={isFilm(props.album.audioFormats)}>
          <FilmChaptersEditor reference={props.album.reference} />
        </Show>
        <CreditEditor
          reference={props.album.reference}
          onSaved={() => albumRead.refetchAfterWrite()}
        />
        <CatalogueProvenance reference={props.album.reference} />
      </div>
    </article>
  );
}

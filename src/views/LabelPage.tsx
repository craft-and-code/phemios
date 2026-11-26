import { Pagination } from "../components/Pagination";
import { CATALOGUE_PAGE_SIZE, createDemandCatalogue } from "../library/demand-catalogue";
import { AnnotationPanel } from "../components/AnnotationPanel";
import { CatalogueProvenance } from "../components/CatalogueEvidence";

import { BiographyLanguageNotice } from "../components/BiographyLanguageNotice";
import { LabelLogoCredit } from "../components/LabelLogoCredit";
import { LabelLogo } from "../components/LabelLogo";
import { BiographyMore } from "../components/BiographyMore";
import {
  bindBiographyNavigation,
  type BiographyReaderNavigation,
} from "../library/biography-navigation";
import { ArtistBiography } from "../components/ArtistBiography";
import { createBiographyReading } from "../library/biography-reading-state";
import { createBiographyArticleLinker } from "../library/biography-catalog";
import {
  downloadEncyclopedia,
  readEncyclopediaTitle,
  readCachedBiography,
  hasWebServices,
} from "../platform/desktop";
import { Feedback } from "../components/Feedback";
import { BiographyText } from "../components/BiographyText";
import { createMemo, onCleanup, Show } from "solid-js";
import type { CatalogueViewportNavigation } from "../navigation/history";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { requestAede } from "../platform/desktop";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { parseLabelDetail, type LabelDetail } from "../library/labels";
import { sourceLink } from "../library/server";
import { referenceSource } from "../library/sources";
import { LabelAlbumsView } from "../components/LabelAlbumsView";
import { AlbumGrid } from "../components/AlbumGrid";
import { SourceBadge } from "../components/SourceBadge";
/** Attributed label biography precedes its owned albums, with explicit missing-cache feedback. */
export function LabelPage(
  props: BiographyReaderNavigation & {
    reference: string;
    navigation?: CatalogueViewportNavigation;
    onTitle: (name: string) => void;
  },
) {
  const library = useLibrary();
  const source = () => referenceSource(props.reference);
  const snapshot = () => library.publicSnapshot(source());
  const authority = createMemo(() =>
    JSON.stringify([snapshot()?.server, snapshot()?.accountId, library.parental.viewScope()]),
  );
  const window = createMemo(() => ({
    reference: props.reference,
    session: library.sessionFor(props.reference),
    authority: authority(),
  }));
  const result = createDiagnosticRead(
    () => ({ window: window(), snapshot: snapshot() }),
    async ({ window, snapshot }, admission): Promise<LabelDetail> => {
      const { reference, session } = window;
      const cached =
        !session || session.server === snapshot?.server
          ? snapshot?.labels?.find((row) => row.reference === reference)
          : undefined;
      let detail: LabelDetail | undefined = cached;
      if (session) {
        let raw: unknown;
        try {
          raw = await requestAede(
            "/api/v1/label",
            {
              ref: reference,
              ...(snapshot?.catalogueOnDemand ? { metadata_only: "true" } : {}),
            },
            "GET",
            null,
            referenceSource(reference),
            session,
          );
        } catch (failure) {
          if (!cached) throw failure;
        }
        if (raw !== undefined) detail = parseLabelDetail(raw, reference);
      }
      if (!detail)
        throw new Error(
          t("Ce label n’est pas encore enregistré dans ce cache. Synchronisez la bibliothèque."),
        );
      if (admission.current()) props.onTitle(detail.name);
      return detail;
    },
    { retainWithin: (key) => key.window },
  );
  const detail = result.current;
  const biography = createBiographyReading(
    () => {
      const row = detail();
      if (!row) return;
      const credit = row.biography;
      return { reference: props.reference, ...(credit ? { biographyCredit: credit } : {}) };
    },
    readEncyclopediaTitle,
    readCachedBiography,
    props.retainedBiography,
  );
  bindBiographyNavigation(biography, () => detail()?.name ?? "", props);
  const deferred = createDemandCatalogue(
    "albums",
    () => ({ source: source(), query: { label: props.reference } }),
    false,
    undefined,
    props.navigation?.retainedCatalogue,
  );
  if (props.navigation)
    onCleanup(props.navigation.bindCatalogueViewport({ capture: deferred.position }));
  const albums = createMemo(() => {
    if (deferred.active()) return deferred.current()?.items ?? [];
    const references = detail()?.releases;
    if (!references?.length) return [];
    const included = new Set(references);
    return library.albums().filter((album) => included.has(album.reference));
  });
  return (
    <Show
      when={biography.reading()}
      fallback={
        <LabelAlbumsView
          loading={(result.loading() && !detail()) || (deferred.loading() && !deferred.current())}
          error={result.error() || deferred.error()}
          ready={!!detail()}
          reference={props.reference}
          technical={<CatalogueProvenance reference={props.reference} />}
          incomplete={!deferred.active() && (detail()?.releases.length ?? 0) > albums().length}
          header={
            <Show when={detail()}>
              {(row) => (
                <header class="artist-hero">
                  <LabelLogo
                    reference={props.reference}
                    name={row().name}
                    available={row().logo}
                    large
                  />
                  <div>
                    <p class="eyebrow">{t("LABEL")}</p>
                    <div class="detail-title">
                      <h1>{row().name}</h1>
                      <SourceBadge reference={props.reference} />
                    </div>
                    <LabelLogoCredit
                      reference={props.reference}
                      available={row().logo}
                      source={row().logoDiscogsSource}
                    />
                    <Show when={row().logoCredit}>
                      {(credit) => (
                        <p class="muted">
                          <a href={credit().source} target="_blank" rel="noreferrer">
                            Wikimedia Commons
                          </a>
                          {" · "}
                          {credit().author}
                          {" · "}
                          <a href={credit().licenceUrl} target="_blank" rel="noreferrer">
                            {credit().licence}
                          </a>
                        </p>
                      )}
                    </Show>
                  </div>
                </header>
              )}
            </Show>
          }
          biography={
            <Show
              when={
                detail()?.biography?.text.trim() || biography.target() || biography.error()
                  ? detail()
                  : undefined
              }
            >
              {(row) => (
                <section class="biography">
                  <h2>{t("Biographie")}</h2>
                  <BiographyLanguageNotice language={row().biography?.lang} />
                  <p class="label-biography">
                    <BiographyText
                      onYear={props.onBiographyYear}
                      onGenre={props.onBiographyGenre}
                      reference={props.reference}
                      text={row().biography?.text ?? ""}
                    />
                    <Show when={biography.target()}>
                      <BiographyMore
                        busy={biography.busy()}
                        disabled={!hasWebServices()}
                        onOpen={() => {
                          if (hasWebServices()) void biography.open();
                        }}
                      />
                    </Show>
                  </p>
                  <Show when={row().biography}>
                    {(prose) => (
                      <small>
                        <Show when={sourceLink(prose().url)} fallback={prose().url}>
                          {(url) => (
                            <a href={url()} target="_blank" rel="noreferrer">
                              {prose().source === "discogs"
                                ? "Data provided by Discogs."
                                : t("Source de la biographie")}
                            </a>
                          )}
                        </Show>{" "}
                        · {prose().source} · {prose().lang} · {prose().licence}
                      </small>
                    )}
                  </Show>

                  <Feedback error message={biography.error()} onClose={biography.clearError} />
                </section>
              )}
            </Show>
          }
        >
          <AnnotationPanel reference={props.reference} kind="label" />
          <AlbumGrid
            albums={albums()}
            withFavourite
            chronological
            emptyIcon="label"
            visibleArtwork={deferred.active()}
          />
          <Show when={deferred.active() && (deferred.offset() || deferred.current()?.more)}>
            <Pagination
              offset={deferred.offset()}
              size={CATALOGUE_PAGE_SIZE}
              count={albums().length}
              more={deferred.current()?.more ?? false}
              busy={deferred.loading()}
              onOffset={deferred.setOffset}
            />
          </Show>
        </LabelAlbumsView>
      }
    >
      {(article) => {
        const linker = createBiographyArticleLinker(article, () => props.reference);
        return (
          <ArtistBiography
            article={article()}
            onDownload={hasWebServices() ? downloadEncyclopedia : undefined}
            artist={detail()?.name ?? ""}
            renderText={(text) => (
              <BiographyText
                onYear={props.onBiographyYear}
                reference={props.reference}
                text={text}
                linker={linker()}
                onGenre={props.onBiographyGenre}
              />
            )}
            photos={[]}
            error={biography.error()}
            onDismissError={biography.clearError}
          />
        );
      }}
    </Show>
  );
}

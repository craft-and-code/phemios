import { For, Show, createSignal, onCleanup } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { collectionSummary, readCollectionRadios } from "../library/collection-content";
import { requestAede } from "../platform/desktop";
import { LibraryPickerRow } from "./LibraryPickerRow";
import { StationLogo } from "./StationLogo";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import { createAccountRadioFavourites, radioFavouriteOwner } from "../radio/account-favourites";
import { loadRadioLogo } from "../radio/logo-provider";
import { ActionButton } from "./ActionButton";
import { QueueAppendView } from "./QueueAppendView";
import { t } from "../i18n";
import { AlbumGrid } from "./AlbumGrid";
import { LibraryCoverSize } from "./LibraryCoverSize";
import { createToolPreferences } from "../library/tool-preferences";
import { CoverFlow } from "./CoverFlow";
import { createMemo } from "solid-js";
import { filterAlbums } from "../library/filtering";
import { createCollectionAlbums } from "../library/collection-albums";
import { useLibrary } from "../library/context";
import { CollectionAlbumsView } from "./CollectionAlbumsView";
import { useViewSession } from "../navigation/ViewSession";
import { createCollectionDisplay } from "../navigation/view-session";
/** Owner-bound data acquisition delegates every presentation to the same content view. */
export function CollectionAlbums(props: {
  name: string;
  id?: string | undefined;
  compact: boolean;
  onBack?: (() => void) | undefined;
  query?: string | undefined;
}) {
  const library = useLibrary();
  const preferences = createToolPreferences();
  const coverSize = () => preferences.coverSize("collections");
  const { collectionDisplay } = useViewSession();
  const transientDisplay = createCollectionDisplay(props.compact);
  const display = createMemo(() => {
    const owner = library.session();
    return owner && props.id
      ? collectionDisplay(owner, library.source(), props.id, props.compact)
      : transientDisplay;
  });
  const read = createCollectionAlbums(() => {
    const session = library.session();
    const source = library.source();
    const snapshot = library.publicSnapshot(source);
    return session
      ? {
          name: props.name,
          id: props.id,
          session,
          source,
          albums: snapshot?.catalogueOnDemand ? [] : library.albums(),
          snapshot,
          policy: library.parental.viewScope(),
        }
      : false;
  });
  const [revision, setRevision] = createSignal(0);
  const changed = () => setRevision((n) => n + 1);
  window.addEventListener("phemios-collections-changed", changed);
  onCleanup(() => window.removeEventListener("phemios-collections-changed", changed));
  const radioRead = createDiagnosticRead(
    () =>
      library.session()
        ? {
            name: props.name,
            id: props.id,
            source: library.source(),
            owner: library.session()!,
            revision: revision(),
          }
        : false,
    async (key) => {
      const raw = await requestAede<{ radio_count?: unknown }>(
        "/api/me/v1/collection",
        key.id ? { id: key.id } : { name: key.name },
        "GET",
        null,
        key.source,
        key.owner,
      );
      if (raw && raw.radio_count === undefined) return [];
      const row = collectionSummary(raw);
      return (
        (await readCollectionRadios(
          row,
          key.source,
          key.owner,
          () =>
            library.session() === key.owner &&
            library.source() === key.source &&
            (key.id ? props.id === key.id : props.name === key.name) &&
            revision() === key.revision,
        )) ?? []
      );
    },
  );
  const radioFavourites = createAccountRadioFavourites(
    () =>
      radioRead.current()?.length
        ? radioFavouriteOwner(library.source(), library.session())
        : undefined,
    (owner, method, body) =>
      requestAede("/api/me/v1/preferences", {}, method, body ?? null, owner.source, owner.session),
  );
  const filtered = createMemo(() => {
    const albums = read.current();
    return albums
      ? filterAlbums(albums, library.artists(), {
          mode: "none",
          years: [0, 9999],
          alphabet: [0, 26],
          includeUnknownYear: true,
          query: props.query ?? "",
        })
      : undefined;
  });
  return (
    <Show when={display()} keyed>
      {(state) => (
        <CollectionAlbumsView
          extra={
            <Show when={radioRead.current()?.length}>
              <section class="collection-radios">
                <h2>{t("Radios")}</h2>
                <Feedback error message={radioFavourites.error()} />
                <For each={radioRead.current()}>
                  {(station) => (
                    <LibraryPickerRow
                      title={station.name}
                      detail={station.country}
                      artwork={
                        <StationLogo
                          uuid={station.uuid}
                          image={station.image}
                          load={loadRadioLogo}
                        />
                      }
                      action={
                        <div class="settings-actions">
                          <button
                            type="button"
                            class="icon-button quiet radio-favourite"
                            aria-label={
                              radioFavourites.has(station.uuid)
                                ? t("Retirer {0} des radios favorites", station.name)
                                : t("Ajouter {0} aux radios favorites", station.name)
                            }
                            aria-pressed={radioFavourites.has(station.uuid)}
                            disabled={
                              !radioFavourites.available() ||
                              radioFavourites.busy() ||
                              library.session()?.account.role === "auditor"
                            }
                            onClick={() => void radioFavourites.toggle(station)}
                          >
                            <Icon name="heart" />
                          </button>
                          <ActionButton
                            icon="play"
                            type="button"
                            disabled={library.player.busy()}
                            onClick={() => void library.radio.start(station)}
                          >
                            {t("Lire")}
                          </ActionButton>
                          <QueueAppendView
                            reference={station.uuid}
                            title={station.name}
                            scope={library.session()}
                            onAppend={() => library.player.appendRadio(station)}
                          />
                        </div>
                      }
                    />
                  )}
                </For>
              </section>
            </Show>
          }
          hasExtra={!!radioRead.current()?.length}
          name={props.name}
          albums={filtered()}
          loading={read.loading() || radioRead.loading()}
          error={read.error() || radioRead.error()}
          sizing={
            <LibraryCoverSize
              preferences={preferences}
              section={"collections"}
              disabled={state.presentation() === "cover-flow"}
            />
          }
          grid={(albums) => (
            <AlbumGrid albums={albums} coverSize={coverSize()} withFavourite visibleArtwork />
          )}
          flow={(albums, position, reverse) => (
            <CoverFlow
              albums={albums}
              position={position}
              reverse={reverse}
              withFavourite
              visibleArtwork
            />
          )}
          display={state}
          onBack={() => props.onBack?.()}
        />
      )}
    </Show>
  );
}

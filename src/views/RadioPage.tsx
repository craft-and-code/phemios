import { RadioStreams } from "../components/RadioStreams";
import { RadioDialTicker } from "../components/RadioDialTicker";
import { createHeadlineRead } from "../radio/headline-read";
import { fetchRadioHeadlines, headlineLanguage } from "../radio/headlines";
import { RadioEditorial } from "../components/RadioEditorial";
import type { Station } from "../radio/directory";
import { RadioStationDetail } from "../components/RadioStationDetail";
import {
  RadioStationNotes,
  type RadioNoteScope,
  type RadioNoteEdit,
} from "../components/RadioStationNotes";
import { sourceCapabilities } from "../library/album-visibility";
import { RadioStreamChips } from "../components/RadioStreamChips";
import { stationsByStream, type StreamFilters } from "../radio/stream-filters";
import { radioTrackTitle } from "../radio/now-playing";
import { RadioGenreChips } from "../components/RadioGenreChips";
import { radioGenres, radiosInGenre } from "../radio/genres";
import { loadRadioLogo } from "../radio/logo-provider";
import { RadioStationDisplay } from "../components/RadioStationDisplay";
import { RadioStationGallery } from "../components/RadioStationGallery";
import { webEnabled } from "../web/runtime";
import { activeRadioStation, createRadioDialTransport } from "../radio/dial-transport";
import { RadioWave } from "../components/RadioWave";
import { radioBrowseSession } from "../radio/browse-session";
import { createRadioTuner, radioTuningKey } from "../radio/tuner";
import { createRadioTuningSound } from "../radio/tuning-sound";
import { createRadioTuningAudio } from "../radio/tuning-audio";
import { Feedback } from "../components/Feedback";
import { CountryGlobe } from "../components/CountryGlobe";
import { createDirectoryCount } from "../radio/directory-count";
import { createDirectorySearch } from "../radio/directory-search";
import {
  systemRadioCountry,
  radioCountryPreference,
  radioCountryKey,
  resetRadioCriteria,
  followRadioCountry,
} from "../radio/location";
import { EmptyState } from "../components/EmptyState";
import { RadioSearch } from "../components/RadioSearch";
import { RadioFavourites } from "../components/RadioFavourites";
import { createAccountRadioFavourites, radioFavouriteOwner } from "../radio/account-favourites";
import { readRadioFavourites } from "../radio/favourites";
import { locale } from "../i18n";
import { t } from "../i18n";
import {
  batch,
  createMemo,
  createSignal,
  createEffect,
  For,
  Show,
  on,
  onMount,
  onCleanup,
} from "solid-js";
import { Icon } from "../components/Icon";
import { ActionButton } from "../components/ActionButton";
import { useLibrary } from "../library/context";
import {
  radioHeadlinesAvailable,
  hasWebServices,
  isNative,
  searchEncyclopedia,
  readEncyclopediaTitle,
  readCachedBiography,
  radioStatistics,
  readRadioHeadlines,
  searchRadio,
  requestAede,
} from "../platform/desktop";

const radioEditorialServices = {
  search: searchEncyclopedia,
  article: readEncyclopediaTitle,
  cached: readCachedBiography,
};

/** An Internet-station dial indexes the current directory page, without inventing FM frequencies. */
export function RadioPage(props: { query: string }) {
  const library = useLibrary(),
    radio = library.radio;
  const retained = radioBrowseSession.read();
  const [inspected, setInspected] = createSignal<Station | undefined>(
    radioBrowseSession.takeInspection() ?? retained?.inspected,
  );
  const inspectedUuid = createMemo(() => inspected()?.uuid);
  const notesScope = createMemo<RadioNoteScope | undefined>(() => {
    const station = inspectedUuid(),
      session = library.session(),
      source = library.source();
    return station && session ? { station, session, source } : undefined;
  });
  async function stationNote(scope: RadioNoteScope, edit?: RadioNoteEdit) {
    if (!edit) {
      const capabilities = await sourceCapabilities(scope.source, scope.session);
      if (notesScope() !== scope) return;
      if (!capabilities.includes("radio_note_v1"))
        throw Error(t("Mettez à jour puis redémarrez Aède pour utiliser les notes radio."));
    }
    if (notesScope() !== scope) return;
    return requestAede(
      "/api/me/v1/radio-note",
      { station: scope.station },
      edit ? "PUT" : "GET",
      edit ?? null,
      scope.source,
      scope.session,
    );
  }
  const favourites = createAccountRadioFavourites(
    () => radioFavouriteOwner(library.source(), library.session()),
    (owner, method, body) =>
      requestAede("/api/me/v1/preferences", {}, method, body ?? null, owner.source, owner.session),
  );
  const legacy = () => {
    try {
      return readRadioFavourites(localStorage);
    } catch {
      return [];
    }
  };
  const writable = () =>
    favourites.available() && library.session()?.account.role !== "auditor" && !favourites.busy();
  const [name, setName] = createSignal(retained?.draft.name ?? props.query),
    [country, setCountry] = createSignal(retained?.draft.country ?? ""),
    [tag, setTag] = createSignal(retained?.draft.tag ?? "");
  const [secureOnly, setSecureOnly] = createSignal(retained?.draft.secureOnly ?? true);
  const [preferenceError, setPreferenceError] = createSignal("");
  const [visible, setVisible] = createSignal(false);
  const [newsAvailable, setNewsAvailable] = createSignal<boolean>();
  const counter = createDirectoryCount(radioStatistics),
    count = counter.value,
    countError = counter.error;
  const directory = createDirectorySearch(
    () => ({ name: name(), country: country(), tag: tag(), secureOnly: secureOnly() }),
    (criteria, page) =>
      searchRadio(criteria.name, criteria.country, criteria.tag, page, criteria.secureOnly),
    counter.refresh,
    (country) => {
      try {
        localStorage.setItem(radioCountryKey, JSON.stringify(country));
        setPreferenceError("");
      } catch (failure) {
        setPreferenceError(String(failure));
      }
    },
    retained?.directory,
  );
  const {
    stations: pageStations,
    more,
    offset,
    selected,
    busy,
    error,
    loaded,
    search,
    setSelected,
  } = directory;
  const [genre, setGenre] = createSignal<string | undefined>(retained?.genre);
  const genres = createMemo(() => radioGenres(pageStations()));
  createEffect(() => {
    const held = genre();
    if (held && !genres().some((row) => row.id === held && row.count > 1)) setGenre(undefined);
  });
  const [streamFilters, setStreamFilters] = createSignal<StreamFilters>(retained?.stream ?? {});
  const genreStations = createMemo(() => radiosInGenre(pageStations(), genre()));
  const stations = createMemo(() => stationsByStream(genreStations(), streamFilters()));
  createEffect(
    on(
      pageStations,
      () =>
        batch(() => {
          setGenre(undefined);
          setStreamFilters({});
        }),
      { defer: true },
    ),
  );
  const chosen = () => stations()[selected()];
  const liveStation = () => activeRadioStation(radio.station(), radio.status());
  const displayed = () => liveStation() ?? chosen();
  const streamTrack = library.radioTrack;
  const streamTitle = () => {
    const track = streamTrack();
    return track && radioTrackTitle(track);
  };
  const newsCountry = () => (/^[A-Z]{2}$/.test(country()) ? country() : undefined);
  const edition = createMemo(() => {
    const code = newsCountry();
    if (!visible() || inspected() || !newsAvailable() || !code) return false;
    const interfaceLanguage = locale();
    return { code, language: headlineLanguage(code, interfaceLanguage), interfaceLanguage };
  });
  const news = createHeadlineRead(
    edition,
    ({ code, language, interfaceLanguage }, signal) =>
      fetchRadioHeadlines(code, language, signal, readRadioHeadlines, interfaceLanguage),
    () => radio.status() === "playing",
  );
  const dialTransport = createRadioDialTransport(displayed, radio, busy);
  const tuner = createRadioTuner({
    stations,
    selected,
    select: setSelected,
    station: radio.station,
    status: radio.status,
    revision: radio.revision,
    pause: radio.pause,
    cancelled: () => tuningSound.finish(),
    start: radio.start,
  });
  const tuningVolume = () =>
    library.podcast.episode()
      ? library.podcast.volume()
      : radio.station()
        ? radio.volume()
        : library.player.muted()
          ? 0
          : library.player.state().volume;
  const tuningAudio = createRadioTuningAudio();
  const tuningSound = createRadioTuningSound({
    audio: tuningAudio,
    preset: "whistle",
    volume: tuningVolume,
    error: () => setPreferenceError(t("Le son de réglage radio n’est pas disponible.")),
  });
  let tuningPointer: number | undefined;
  const moveSound = (event: PointerEvent) => {
    if (tuningSound.move({ id: event.pointerId, x: event.clientX })) tuner.interrupt();
  };
  const releaseSound = (event: PointerEvent) => {
    if (tuningPointer !== event.pointerId) return;
    tuningPointer = undefined;
    tuningSound.finish(event.pointerId);
    tuner.finish();
  };
  const cancelPointer = (event: PointerEvent) => {
    if (tuningPointer === event.pointerId) cancelTuning();
  };
  const cancelTuning = () => {
    tuningPointer = undefined;
    tuningSound.finish();
    tuner.cancel();
  };
  const hideTuning = () => {
    if (document.hidden) cancelTuning();
  };
  createEffect(() => tuningSound.volume(tuningVolume()));
  createEffect(() => {
    const playing = radio.station(),
      rows = stations();
    if (!playing) return;
    const index = rows.findIndex((station) => station.uuid === playing.uuid);
    if (index >= 0) setSelected(index);
  });
  onCleanup(() =>
    radioBrowseSession.remember(
      { name: name(), country: country(), tag: tag(), secureOnly: secureOnly() },
      directory.snapshot(),
      genre(),
      streamFilters(),
      inspected(),
    ),
  );
  createEffect(() => {
    stations();
    tuningSound.finish();
  });
  onCleanup(tuningSound.dispose);
  onMount(() => {
    window.addEventListener("pointermove", moveSound);
    window.addEventListener("pointerup", releaseSound);
    window.addEventListener("pointercancel", cancelPointer);
    window.addEventListener("blur", cancelTuning);
    const updateVisibility = () => {
      setVisible(!document.hidden);
      hideTuning();
    };
    document.addEventListener("visibilitychange", updateVisibility);
    updateVisibility();
    let mounted = true;
    void radioHeadlinesAvailable().then(
      (available) => {
        if (mounted) setNewsAvailable(available);
      },
      () => {
        if (mounted) setNewsAvailable(false);
      },
    );
    onCleanup(() => {
      mounted = false;
      window.removeEventListener("pointermove", moveSound);
      window.removeEventListener("pointerup", releaseSound);
      window.removeEventListener("pointercancel", cancelPointer);
      window.removeEventListener("blur", cancelTuning);
      document.removeEventListener("visibilitychange", updateVisibility);
    });
    if (!retained) {
      const playingCountry = radio.status() === "playing" && radio.station()?.countryCode;
      if (playingCountry) setCountry(playingCountry);
      else {
        try {
          setCountry(radioCountryPreference(localStorage, navigator.languages));
        } catch (failure) {
          setCountry(systemRadioCountry(navigator.languages));
          setPreferenceError(String(failure));
        }
      }
    }
    if (hasWebServices()) void directory.resume();
  });
  followRadioCountry(radio, (code) => {
    if (code === country()) return;
    setCountry(code);
    if (hasWebServices()) void search(0, true, false);
  });
  return (
    <Show
      when={inspected()}
      fallback={
        <section class="page radio-page radio-explorer">
          <aside class="radio-world">
            <CountryGlobe
              artists={[]}
              directory
              selected={country() ? [country()] : []}
              focus={country()}
              onReset={() => {
                const home = resetRadioCriteria(navigator.languages, secureOnly());
                setCountry(home.country);
                setName(home.name);
                setTag(home.tag);
                directory.clear();
                if (hasWebServices()) void search(0, true);
                return home.country;
              }}
              onSelect={(value) => {
                setCountry(value ?? "");
                if (hasWebServices()) void search(0, true);
              }}
            />
            <Show when={library.session()}>
              <RadioFavourites
                onInspect={(station) =>
                  setInspected(pageStations().find((row) => row.uuid === station.uuid) ?? station)
                }
                loadLogo={loadRadioLogo}
                favourites={favourites}
                radio={radio}
                writable={writable()}
              />
            </Show>
            <Show when={writable() && !favourites.stations().length && legacy().length}>
              <button onClick={() => void favourites.importDevice(legacy())}>
                {t("Importer les radios favorites de cet appareil")}
              </button>
            </Show>
          </aside>
          <div class="radio-results">
            <p class="intro">{t("Explorez les radios Internet du monde entier.")}</p>
            <RadioSearch
              httpsOnly={webEnabled()}
              value={{ name: name(), country: country(), tag: tag(), secureOnly: secureOnly() }}
              change={(value) => {
                if (value.name !== undefined) setName(value.name);
                if (value.country !== undefined) setCountry(value.country);
                if (value.tag !== undefined) setTag(value.tag);
                if (value.secureOnly !== undefined) setSecureOnly(value.secureOnly);
              }}
              submit={() => void search(0, true)}
              busy={busy()}
              available={hasWebServices()}
            />

            <Show when={!hasWebServices()}>
              <p class="notice">
                {t(
                  "L’annuaire et l’écoute Internet sont disponibles dans l’application desktop.",
                )}{" "}
              </p>
            </Show>
            <Show when={preferenceError()}>
              <Feedback
                error
                durationMs={5000}
                pauseOnInteraction={false}
                message={preferenceError()}
                onClose={() => setPreferenceError("")}
              />
            </Show>
            <Show when={error()}>
              <Feedback
                error
                durationMs={5000}
                pauseOnInteraction={false}
                message={error()}
                onClose={directory.clearError}
              />
            </Show>
            <Show when={directory.canRetry()}>
              <ActionButton type="button" icon="refresh" onClick={() => void directory.retry()}>
                {t("Réessayer")}
              </ActionButton>
            </Show>
            <Show when={count()}>
              <p class="muted">
                {count()!.toLocaleString(locale())}{" "}
                {t(
                  "entrées dans Radio Browser · recherche dans l’annuaire complet · affichage par 50.",
                )}{" "}
              </p>
            </Show>
            <Show when={countError()}>
              <Feedback error durationMs={5000} pauseOnInteraction={false} message={countError()} />
            </Show>
            <Show
              when={pageStations().length || liveStation() || (hasWebServices() && newsCountry())}
            >
              <div class="radio-tuner">
                <Show when={displayed()}>
                  <RadioStationDisplay
                    station={displayed()}
                    position={
                      displayed()?.uuid === chosen()?.uuid && chosen()
                        ? offset() + selected() + 1
                        : undefined
                    }
                    status={liveStation() ? radio.status() : undefined}
                    loadLogo={loadRadioLogo}
                  >
                    <Show when={displayed()}>
                      {(station) => (
                        <button
                          type="button"
                          class="icon-button quiet radio-favourite"
                          aria-label={
                            favourites.has(station().uuid)
                              ? t("Retirer {0} des radios favorites", station().name)
                              : t("Ajouter {0} aux radios favorites", station().name)
                          }
                          aria-pressed={favourites.has(station().uuid)}
                          disabled={!writable()}
                          onClick={() => void favourites.toggle(station())}
                        >
                          <Icon name="heart" />
                        </button>
                      )}
                    </Show>
                    <button
                      class="play-button"
                      aria-label={
                        dialTransport.stopping()
                          ? t("Arrêter la radio")
                          : t("Écouter la station sélectionnée")
                      }
                      disabled={dialTransport.disabled()}
                      onClick={dialTransport.activate}
                    >
                      <Icon name={dialTransport.stopping() ? "stop" : "play"} />
                    </button>
                  </RadioStationDisplay>
                </Show>
                <div class="radio-dial">
                  <RadioDialTicker
                    track={streamTitle()}
                    country={newsCountry()}
                    available={newsAvailable()}
                    headlines={news.value()}
                    failed={news.failed()}
                  />
                  <div class="radio-dial-tuning">
                    <svg class="radio-scale" viewBox="0 0 900 120" aria-hidden="true">
                      <Show when={stations().length}>
                        <RadioWave
                          sample={(target) => tuningAudio.sample?.(target) || radio.sample(target)}
                        />
                        <For each={Array.from({ length: stations().length }, (_, i) => i)}>
                          {(i) => {
                            const x = () => 20 + (i / Math.max(1, stations().length - 1)) * 860;
                            return (
                              <g>
                                <line x1={x()} x2={x()} y1={i % 5 === 0 ? 40 : 54} y2="90" />
                                <Show when={i % 5 === 0}>
                                  <text x={x()} y="110" text-anchor="middle">
                                    {String(offset() + i + 1).padStart(2, "0")}
                                  </text>
                                </Show>
                              </g>
                            );
                          }}
                        </For>
                        <line
                          class="radio-needle"
                          x1={20 + (selected() / Math.max(1, stations().length - 1)) * 860}
                          x2={20 + (selected() / Math.max(1, stations().length - 1)) * 860}
                          y1="21"
                          y2="88"
                        />
                      </Show>
                    </svg>
                    <Show when={stations().length}>
                      <input
                        class="radio-dial-input"
                        type="range"
                        min="0"
                        max={stations().length - 1}
                        step="1"
                        value={selected()}
                        aria-label={t("Sélectionner une station sur le cadran")}
                        aria-valuetext={chosen()?.name ?? ""}
                        onPointerDown={(event) => {
                          if (event.button !== 0 || !event.isPrimary) return;
                          tuningPointer = event.pointerId;
                          tuner.begin();
                          if (stations().length > 1)
                            tuningSound.begin({ id: event.pointerId, x: event.clientX });
                        }}
                        onInput={(e) => tuner.preview(Number(e.currentTarget.value))}
                        onChange={() => tuner.change()}
                        onPointerUp={releaseSound}
                        onPointerCancel={cancelPointer}
                        onLostPointerCapture={cancelPointer}
                        onKeyDown={(event) => {
                          if (radioTuningKey(event.key)) tuner.begin();
                        }}
                        onKeyUp={(event) => {
                          if (radioTuningKey(event.key)) tuner.finish();
                        }}
                        onBlur={cancelTuning}
                      />
                    </Show>
                  </div>
                </div>
                <Show when={stations().length}>
                  <p class="muted">
                    {t(
                      "Glissez le cadran : l’écoute démarre sur la station choisie quand vous relâchez. Le bouton Play lance l’écoute ; la pochette ouvre la fiche de la radio.",
                    )}{" "}
                  </p>
                </Show>
                <RadioStreamChips
                  stations={genreStations()}
                  filters={streamFilters()}
                  onSelect={(value) =>
                    batch(() => {
                      setStreamFilters(value);
                      setSelected(0);
                    })
                  }
                />
                <RadioGenreChips
                  genres={genres()}
                  total={pageStations().length}
                  selected={genre()}
                  onSelect={(value) =>
                    batch(() => {
                      setGenre(value);
                      setStreamFilters({});
                      setSelected(0);
                    })
                  }
                />
              </div>
            </Show>
            <Feedback error persistent message={library.radioListenLater.error()} />
            <Show when={pageStations().length}>
              <RadioStationGallery
                queueScope={library.session()}
                onAppend={(station) => library.player.appendRadio(station)}
                stations={stations()}
                selected={chosen()?.uuid}
                loadLogo={loadRadioLogo}
                onInspect={setInspected}
                onPlay={(_station, index) => tuner.choose(index)}
                favourite={(station) => favourites.has(station.uuid)}
                onFavourite={(station) => void favourites.toggle(station)}
                writable={writable()}
                later={(station) => library.radioListenLater.has(station.uuid)}
                laterWritable={
                  library.radioListenLater.available() &&
                  !library.radioListenLater.busy() &&
                  library.session()?.account.role !== "auditor"
                }
                onLater={async (station) => {
                  await library.radioListenLater.toggle(station);
                }}
              />
            </Show>
            <Show when={offset() || pageStations().length}>
              <div class="page-heading">
                <button
                  disabled={busy() || offset() === 0}
                  onClick={() => void search(Math.max(0, offset() - 50))}
                >
                  {t("Précédentes")}{" "}
                </button>
                <Show when={pageStations().length}>
                  <span>
                    {t("Stations")} {offset() + 1}–{offset() + pageStations().length}
                  </span>
                </Show>
                <button disabled={busy() || !more()} onClick={() => void search(offset() + 50)}>
                  {t("Suivantes")}{" "}
                </button>
              </div>
            </Show>
            <Show when={loaded() && !stations().length && !busy()}>
              <EmptyState icon="radio">{t("Aucune station pour ces critères.")}</EmptyState>
            </Show>
            <p class="radio-credit">
              {t("Annuaire communautaire")}{" "}
              <a href="https://www.radio-browser.info/" target="_blank" rel="noreferrer">
                {t("Radio Browser")}{" "}
              </a>
              {t(
                ". Chaque entrée décrit un flux ; certaines stations ont plusieurs flux. L’écoute utilise les codecs et la sortie système du navigateur intégré.",
              )}{" "}
            </p>
          </div>
        </section>
      }
    >
      {(station) => (
        <RadioStationDetail
          station={station()}
          track={station().uuid === liveStation()?.uuid ? streamTrack() : undefined}
          streams={
            <RadioStreams
              station={station()}
              request={(name, country, offset) =>
                searchRadio(name, country, "", offset, secureOnly())
              }
              onChoose={(selected) => setInspected(selected)}
            />
          }
          presentation={
            isNative() ? (
              <RadioEditorial station={station()} services={radioEditorialServices} />
            ) : undefined
          }
          notes={
            <Show when={notesScope()} keyed>
              {(scope) => <RadioStationNotes scope={scope} request={stationNote} />}
            </Show>
          }
          loadLogo={loadRadioLogo}
          onBack={() => setInspected(undefined)}
          busy={radio.station()?.uuid === station().uuid && radio.status() === "connecting"}
          error={
            (radio.station()?.uuid === station().uuid ? radio.error() : "") ||
            favourites.error() ||
            library.radioListenLater.error()
          }
          onPlay={() => void radio.start(station())}
          onAppend={() => library.player.appendRadio(station())}
          favourite={favourites.has(station().uuid)}
          scope={library.session()}
          later={library.radioListenLater.has(station().uuid)}
          laterWritable={
            library.radioListenLater.available() &&
            !library.radioListenLater.busy() &&
            library.session()?.account.role !== "auditor"
          }
          onLater={async () => {
            await library.radioListenLater.toggle(station());
          }}
          writable={writable()}
          onFavourite={() => void favourites.toggle(station())}
        />
      )}
    </Show>
  );
}

import { PlaybackClock } from "../components/PlaybackClock";
import { PlaybackVideoMirror } from "../components/PlaybackVideoMirror";
import { copyText } from "../platform/clipboard";
import { PlaybackVideo } from "../components/PlaybackVideo";
import { PlaybackPodcast } from "../components/PlaybackPodcast";
import { PlaybackRadio } from "../components/PlaybackRadio";
import { activeRadioStation } from "../radio/dial-transport";
import { loadRadioLogo } from "../radio/logo-provider";
import { PlaybackDsp, PlaybackDspReset } from "../components/PlaybackDsp";
import { PlaybackDetails } from "../components/PlaybackDetails";
import { PlaybackTrackHeader } from "../components/PlaybackTrackHeader";
import { AlbumFormatBadges } from "../components/AlbumFormatBadges";
import { TrackAuthenticityBadges } from "../components/TrackAuthenticityBadges";
import { createCatalogDetail } from "../library/catalog-detail";
import { referenceSource } from "../library/sources";
import { parseTrackDetail } from "../library/track-detail";
import type { AlbumAudioFormat } from "../library/album-format";
import { playbackDspOutput } from "../components/playback-dsp-scope";
import { isNative, radioStoreListing, requestAede } from "../platform/desktop";
import { PlaybackViewActions } from "../components/PlaybackViewActions";
import { useViewSession } from "../navigation/ViewSession";
import { Feedback } from "../components/Feedback";
import { cdReference } from "../cd/model";
import { UntimedLyricsControls } from "../components/UntimedLyricsControls";
import { createUntimedLyrics } from "../visualizer/untimed-lyrics";
import { PlaybackVisualControls } from "../components/PlaybackVisualControls";
import { interfacePreferences } from "../library/account-preferences";
import { lyricAct } from "../visualizer/lyric-treatment";
import {
  createMemo,
  createSignal,
  createEffect,
  on,
  Match,
  Show,
  Switch,
  onMount,
  onCleanup,
} from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createTrackLyrics } from "../library/track-lyrics";
import { announceSetting } from "../library/saved-settings";
import { createTimedLyricPlayback } from "../library/lyrics";
import {
  defaultPlaybackPresentation,
  playbackLayers,
  playbackWords,
  nextFrequencyMode,
  parsePlaybackPresentation,
} from "../visualizer/layers";
import { FrequencyBars } from "../components/FrequencyBars";
import { PlaybackLyrics } from "../components/PlaybackLyrics";
import { PlaybackQueue } from "../components/PlaybackQueue";
import { AudioScene } from "../components/AudioScene";
import { EmptyState } from "../components/EmptyState";
import { Artwork } from "../components/Artwork";
import type { PlaybackPresentation } from "../visualizer/layers";
const audioCdFormat: AlbumAudioFormat = {
  container: "",
  codec: "PCM",
  sample_rate: 44100,
  bit_depth: 16,
};

/** Optional playback workspace; the queue and visuals use the same native clock as the footer. */
export function PlaybackPage(props: {
  presentationOnly?: boolean;
  onYear: (year: number) => void;
  dspAlbum?: string | undefined;
  visible: boolean;
  videoArtist: string | undefined;
}) {
  const library = useLibrary(),
    player = library.player,
    [expanded, setExpanded] = createSignal(false),
    [queue, setQueue] = useViewSession().control("playbackQueue"),
    [orientation, setOrientation] = useViewSession().playbackOrbit,
    [spectrum, setSpectrum] = createSignal(false),
    [ordinaryLyrics, setOrdinaryLyrics] = useViewSession().control("ordinaryLyrics"),
    [floatingLyrics, setFloatingLyrics] = useViewSession().control("floatingLyrics"),
    [barStyle, setBarStyle] = createSignal<"gradient" | "terminal">("gradient"),
    [scene, setScene] = createSignal<PlaybackPresentation>(defaultPlaybackPresentation),
    [error, setError] = createSignal("");
  const television = () => props.presentationOnly === true;
  onMount(() => {
    const toggleQueue = () => {
      if (!television() && props.visible) setQueue((value) => !value);
    };
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !document.querySelector("dialog[open]")
      )
        setExpanded(false);
    };
    window.addEventListener("keydown", escape);
    onCleanup(() => window.removeEventListener("keydown", escape));
    window.addEventListener("phemios-queue-toggle", toggleQueue);
    onCleanup(() => window.removeEventListener("phemios-queue-toggle", toggleQueue));
    function restore() {
      setSpectrum(false);
      setBarStyle("gradient");
      setScene(defaultPlaybackPresentation);
      setError("");
      try {
        const savedBands = interfacePreferences.getItem("phemios.spectrum");
        if (savedBands !== null) {
          const value = JSON.parse(savedBands);
          if (typeof value !== "boolean") throw new Error(t("Préférences invalides."));
          setSpectrum(value);
        }
        const savedStyle = interfacePreferences.getItem("phemios.spectrum-style");
        if (savedStyle) {
          const value = JSON.parse(savedStyle);
          if (!["gradient", "terminal"].includes(value))
            throw new Error(t("Préférences invalides."));
          setBarStyle(value);
        }
        const raw = interfacePreferences.getItem("phemios.visualizer");
        if (raw) {
          const value = parsePlaybackPresentation(JSON.parse(raw));
          if (value === undefined) throw new Error(t("Préférences invalides."));
          setScene(value);
        }
      } catch (failure) {
        setError(String(failure));
      }
    }
    restore();
    const sharedScene = (event: Event) => {
      if (!props.presentationOnly) return;
      const detail = (event as CustomEvent<{ key: string; value: unknown }>).detail;
      if (detail?.key === "phemios.visualizer") {
        const value = parsePlaybackPresentation(detail.value);
        if (value !== undefined) setScene(value);
      } else if (detail?.key === "phemios.spectrum" && typeof detail.value === "boolean")
        setSpectrum(detail.value);
      else if (
        detail?.key === "phemios.spectrum-style" &&
        (detail.value === "gradient" || detail.value === "terminal")
      )
        setBarStyle(detail.value);
    };
    window.addEventListener("phemios-setting-save", sharedScene);
    onCleanup(() => window.removeEventListener("phemios-setting-save", sharedScene));
    window.addEventListener("phemios-settings-loaded", restore);
    onCleanup(() => window.removeEventListener("phemios-settings-loaded", restore));
  });
  createEffect(
    on(
      () => props.dspAlbum,
      (reference) => {
        if (reference) setScene("dsp");
      },
    ),
  );
  const video = library.albumVideo;
  createEffect(() => {
    if (!props.visible) setExpanded(false);
  });
  const station = () => activeRadioStation(library.radio.station(), library.radio.status());
  const episode = () => library.podcast.episode();
  const words = createTrackLyrics({
    timing: library.lyricsTiming,
    reference: () =>
      video.current() || station() || episode() ? "" : (player.current()?.reference ?? ""),
    available: () => undefined,
    session: () => library.sessionFor(player.current()?.reference ?? ""),
    jobs: library.tasks.jobs,
    detail: true,
  });
  const lyrics = words.lyrics;
  const manual = createUntimedLyrics(() => player.current()?.reference, lyrics),
    phrase = manual.index,
    plain = manual.lines;
  const {
    cues: timedCues,
    index: timedIndex,
    cue: timedCue,
  } = createTimedLyricPlayback(lyrics, player.seekPosition);
  const active = () =>
    !!player.current() && ["playing", "paused", "connecting"].includes(player.state().status);
  const catalogueTrack = createMemo(() => {
    const current = player.current();
    if (
      (!props.visible && !television()) ||
      !active() ||
      scene() === "dsp" ||
      video.current() ||
      station() ||
      episode() ||
      current?.radio ||
      current?.video ||
      !current?.reference.startsWith("track:") ||
      cdReference(current.reference)
    )
      return;
    return current.reference;
  });
  const detail = createCatalogDetail(
    catalogueTrack,
    () => {
      const reference = catalogueTrack();
      return reference ? library.sessionFor(reference) : undefined;
    },
    async (ref, owner) =>
      parseTrackDetail(
        await requestAede("/api/v1/track", { ref }, "GET", null, referenceSource(ref), owner),
        ref,
      ),
  );
  const sourceFormat = () =>
    cdReference(player.current()?.reference ?? "") ? audioCdFormat : detail.current()?.properties;
  const badges = () => {
    const format = sourceFormat();
    if (!format) return;
    return (
      <AlbumFormatBadges formats={[format]}>
        <TrackAuthenticityBadges analyses={detail.current()?.analyses ?? []} />
      </AlbumFormatBadges>
    );
  };
  const visualScene = () =>
    ["cover", "dsp"].includes(scene())
      ? "off"
      : (scene() as Exclude<PlaybackPresentation, "cover" | "dsp">);
  function choose(value: PlaybackPresentation) {
    try {
      interfacePreferences.setItem("phemios.visualizer", JSON.stringify(value));
      announceSetting("phemios.visualizer", JSON.stringify(value));
      setScene(value);
      setError("");
    } catch (failure) {
      setError(String(failure));
    }
  }
  function visualControls() {
    return (
      <PlaybackVisualControls
        globalSettings={player.dspConfigured()}
        albumCorrection={
          !!(
            player.current()?.album &&
            library.sessionFor(player.current()!.album!.reference) &&
            library.annotations[player.current()!.album!.reference]?.album_dsp
          )
        }
        correctionBypassed={playbackDspOutput(library, isNative()) !== "local"}
        scene={scene()}
        lyricsVisible={playbackWords(scene(), ordinaryLyrics(), floatingLyrics())}
        synced={lyrics()?.synced}
        spectrum={spectrum()}
        barStyle={barStyle()}
        bandsAvailable={
          !!player.visualState().spectrum_hz?.length && player.state().device !== "@hqplayer"
        }
        onScene={choose}
        onLyrics={() =>
          scene() === "floating"
            ? setFloatingLyrics(!floatingLyrics())
            : setOrdinaryLyrics(!ordinaryLyrics())
        }
        onBands={() => {
          try {
            const next = nextFrequencyMode(spectrum(), barStyle());
            interfacePreferences.setItem("phemios.spectrum-style", JSON.stringify(next.style));
            interfacePreferences.setItem("phemios.spectrum", JSON.stringify(next.visible));
            announceSetting("phemios.spectrum-style", JSON.stringify(next.style));
            announceSetting("phemios.spectrum", JSON.stringify(next.visible));
            setBarStyle(next.style);
            setSpectrum(next.visible);
            setError("");
          } catch (failure) {
            setError(String(failure));
          }
        }}
      />
    );
  }
  return (
    <section
      class="playback-page"
      hidden={!props.visible && !television()}
      classList={{
        "queue-open": !props.presentationOnly && props.visible && queue(),
        "is-immersive": (props.visible && expanded()) || television(),
        "is-television": television(),
        "is-video": !!video.current(),
      }}
    >
      <div class="playback-main">
        <Show when={television() && active() && !video.current() && !station() && !episode()}>
          <PlaybackClock
            position={player.seekPosition()}
            duration={player.visualState().duration_ms}
          />
        </Show>
        <Show when={!props.presentationOnly}>
          <PlaybackViewActions
            expanded={expanded()}
            queue={queue()}
            onExpand={() => setExpanded(!expanded())}
            onQueue={() => setQueue(!queue())}
          >
            <Show when={!video.current() && !station() && !episode() && scene() === "dsp"}>
              <PlaybackDspReset />
            </Show>
          </PlaybackViewActions>
        </Show>
        <div class="playback-stage">
          <Switch
            fallback={
              <>
                <Show when={!props.presentationOnly}>{visualControls()}</Show>
                <Show
                  when={scene() === "dsp"}
                  fallback={
                    <Show
                      when={active()}
                      fallback={
                        <div class="playback-idle">
                          <EmptyState icon="visualizer">{t("Aucun morceau en lecture")}</EmptyState>
                        </div>
                      }
                    >
                      <Show
                        when={scene() === "cover"}
                        fallback={
                          <>
                            <PlaybackTrackHeader
                              title={player.current()?.title}
                              titleHref={
                                player.current()?.radio
                                  ? "#/radio"
                                  : cdReference(player.current()?.reference ?? "")
                                    ? "#/cd"
                                    : `#/track/${encodeURIComponent(player.current()?.reference ?? "")}`
                              }
                              artist={player.current()?.artist}
                              artistReference={player.current()?.album?.artist}
                              cover={
                                <Show when={player.current()?.album}>
                                  {(album) => (
                                    <a href={`#/album/${encodeURIComponent(album().reference)}`}>
                                      <Artwork album={album()} thumbnail />
                                    </a>
                                  )}
                                </Show>
                              }
                              badges={badges()}
                            />
                            <div class="playback-visuals">
                              <Show
                                when={
                                  playbackLayers(
                                    visualScene(),
                                    spectrum(),
                                    !!player.visualState().spectrum_hz?.length,
                                  ).frequencies
                                }
                              >
                                <FrequencyBars
                                  background={props.presentationOnly}
                                  levels={player.visualState().spectrum ?? []}
                                  frequencies={player.visualState().spectrum_hz ?? []}
                                  rate={player.visualState().sample_rate}
                                  style={barStyle()}
                                  position={player.seekPosition()}
                                  reference={player.current()?.reference ?? ""}
                                  playing={player.visualState().status === "playing"}
                                />
                              </Show>
                              <Show when={scene() !== "off"}>
                                <AudioScene
                                  orientation={orientation()}
                                  onOrientation={setOrientation}
                                  background={props.presentationOnly}
                                  scene={visualScene()}
                                  playing={player.visualState().status === "playing"}
                                  levels={player.visualState().levels}
                                />
                              </Show>
                              <Show
                                when={
                                  plain().length &&
                                  playbackWords(scene(), ordinaryLyrics(), floatingLyrics())
                                }
                              >
                                <UntimedLyricsControls
                                  index={phrase()}
                                  total={plain().length}
                                  previous={manual.previous}
                                  next={manual.next}
                                />
                              </Show>
                              <PlaybackLyrics
                                background={television()}
                                audio={{
                                  levels: player.visualState().spectrum ?? [],
                                  frequencies: player.visualState().spectrum_hz ?? [],
                                  position: player.state().position_ms,
                                  reference: player.state().reference,
                                }}
                                playing={player.visualState().status === "playing"}
                                hidden={!playbackWords(scene(), ordinaryLyrics(), floatingLyrics())}
                                floating={scene() === "floating"}
                                typography={{
                                  track: player.current()?.reference ?? "",
                                  phase: lyricAct(
                                    lyrics()?.synced === false ? phrase() : timedIndex(),
                                    lyrics()?.synced === false
                                      ? plain().length
                                      : timedCues().length,
                                  ),
                                }}
                                cue={`${player.current()?.reference}:${lyrics()?.synced === false ? phrase() : timedCue()?.time}`}
                                text={
                                  lyrics()?.synced === false
                                    ? (plain()[phrase()] ?? "")
                                    : (timedCue()?.text ?? "")
                                }
                              />
                            </div>
                            <Show when={error()}>
                              <Feedback error persistent message={error()} />
                            </Show>
                            <Show when={words.error()}>
                              <Feedback error persistent message={words.error()} />
                            </Show>
                          </>
                        }
                      >
                        <PlaybackDetails
                          onYear={props.onYear}
                          presentationOnly={television()}
                          detail={detail}
                          badges={badges()}
                        />
                      </Show>
                    </Show>
                  }
                >
                  <PlaybackDsp albumReference={props.dspAlbum} />
                </Show>
              </>
            }
          >
            <Match when={video.current()}>
              {(selection) => (
                <Show
                  when={!props.presentationOnly}
                  fallback={<PlaybackVideoMirror player={video} />}
                >
                  <PlaybackVideo
                    player={video}
                    selection={selection()}
                    artist={props.videoArtist}
                    expanded={expanded()}
                  />
                </Show>
              )}
            </Match>
            <Match when={episode()}>
              {(playingEpisode) => (
                <Show when={library.podcast.podcast()}>
                  {(feed) => <PlaybackPodcast podcast={feed()} episode={playingEpisode()} />}
                </Show>
              )}
            </Match>
            <Match when={station()}>
              {(radio) => (
                <PlaybackRadio
                  station={radio()}
                  onCopy={(text) => copyText(Promise.resolve(text))}
                  track={library.radioTrack()}
                  lookup={radioStoreListing}
                  loadLogo={loadRadioLogo}
                />
              )}
            </Match>
          </Switch>
        </div>
      </div>
      <Show when={!television() && props.visible && queue()}>
        <PlaybackQueue onClose={() => setQueue(false)} />
      </Show>
    </section>
  );
}

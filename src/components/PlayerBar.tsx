import { ReceiverActions } from "./ReceiverDialog";
import { OutputProfilesView } from "./OutputProfilesView";
import "./OutputProfiles.css";
import type { AirPlayRoute } from "../platform/airplay";
import { ChromecastControl } from "./ChromecastControl";
import { AirPlayControl } from "./AirPlayControl";
import { Feedback } from "./Feedback";
import { playbackDspOutput } from "./playback-dsp-scope";
import { PlaybackNormalizationSelect } from "./PlaybackNormalizationSelect";
import { isNative } from "../platform/desktop";
import { PlaybackModeSelect } from "./PlaybackModeSelect";
import { PlayButton } from "../../packages/ui";
import { webEnabled, webMode } from "../web/runtime";
import { RefreshButton } from "./RefreshButton";
import { NetworkAudio } from "./NetworkAudio";
import { cdReference } from "../cd/model";
import { DurationToggle } from "./DurationToggle";
import { PlayerTransport } from "./PlayerTransport";
import { playbackToggleAction, repeatDisabled } from "../navigation/contextual-play";
import { playbackDisplay, playbackStatusLabel } from "../library/playback-display";
import { playbackTransport } from "../library/playback-transport";
import { ChoiceSelect } from "./ChoiceSelect";
import { WaveformSeek } from "./WaveformSeek";
import { PlayingFavourite } from "./PlayingFavourite";
import { t } from "../i18n";
import { createMemo, createSignal, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { PlayingBars } from "./PlayingBars";
import { CatalogueArtwork } from "./CatalogueArtwork";
import { Artwork } from "./Artwork";
import { Icon } from "./Icon";
import { PlaybackViewLink } from "./PlaybackViewLink";
import { PlayerAudioSettings } from "./PlayerAudioSettings";
import { activeRadioStation } from "../radio/dial-transport";
const time = (ms: number | null) =>
  ms === null
    ? "—"
    : `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
/** The transport follows native consumed frames, independent of the open catalog page. */
export function PlayerBar(
  props: { playbackView?: boolean; airplay?: AirPlayRoute | undefined } = {},
) {
  const [audioOpen, setAudioOpen] = createSignal(false);
  const library = useLibrary(),
    player = library.player,
    state = player.state;
  const refreshIdentity = createMemo(() => ({
    local: library.localSession(),
    server: library.serverSession(),
  }));
  const position = player.seekPosition;
  const displayed = () => playbackDisplay(player.current(), state(), player.queue());
  const preparedVideo = () => !!displayed()?.video;
  const cover = () => displayed()?.album;
  const direct = () => ["dop", "bit-perfect"].includes(player.policy());
  const dop = () => player.policy() === "dop";
  const muted = player.muted;
  const radioActive = () => !!activeRadioStation(library.radio.station(), library.radio.status());
  const externalActive = () => radioActive() || !!library.podcast.episode();
  const active = () => ["playing", "paused"].includes(state().status);
  const timelineVisible = () =>
    ["playing", "paused", "connecting"].includes(state().status) ||
    (state().status === "idle" && !!state().reference && !!displayed());
  const toggleAction = () => playbackToggleAction(state().status);
  const disabled = () => player.busy() || !active();
  const issue = () => t(player.error() || state().error || "");
  const status = () => playbackStatusLabel(player.visualState(), !!displayed());
  return (
    <footer class="player-bar" aria-label={t("Lecture")}>
      <div class="now-playing">
        <Show
          when={cover()}
          fallback={
            <div class="idle-cover">
              <Icon name={preparedVideo() ? "video" : "disc"} />
            </div>
          }
        >
          {(current) => (
            <a
              class="playing-cover"
              href={`#/album/${encodeURIComponent(current().reference)}`}
              aria-label={t("Ouvrir {0}", current().title)}
            >
              <Show when={preparedVideo()} fallback={<Artwork album={current()} thumbnail />}>
                <CatalogueArtwork reference={current().reference} fallbackIcon="video" />
              </Show>
            </a>
          )}
        </Show>
        <span>
          <span class="playing-title-line">
            <strong>
              <Show when={player.current()}>
                {(row) => (
                  <span class="playing-position">
                    {row().number}/{row().albumTotal}
                  </span>
                )}
              </Show>
              <PlayingBars reference={player.current()?.reference ?? ""} />
              <Show
                when={displayed()}
                fallback={
                  <span class="playing-title-placeholder">{t("Aucun morceau en lecture")}</span>
                }
              >
                {(row) => (
                  <a
                    class="playing-track-link"
                    href={
                      row().video
                        ? "#/playback"
                        : cdReference(row().reference)
                          ? "#/cd"
                          : `#/track/${encodeURIComponent(row().reference)}`
                    }
                  >
                    {row().title}
                  </a>
                )}
              </Show>
            </strong>
            <Show
              when={
                player.current() && !player.isCd() && !preparedVideo()
                  ? player.current()
                  : undefined
              }
            >
              {(row) => <PlayingFavourite reference={row().reference} />}
            </Show>
          </span>
          <small class="playing-artist-line">
            <Show when={preparedVideo()}>
              <span class="playing-video-kind" role="img" aria-label={t("Vidéo")}>
                <Icon name="video" />
              </span>
            </Show>
            <Show when={displayed()?.album?.artist} fallback={displayed()?.artist}>
              {(artist) => (
                <a class="playing-artist-link" href={`#/artist/${encodeURIComponent(artist())}`}>
                  {displayed()?.artist}
                </a>
              )}
            </Show>{" "}
            {player.current() ? "· " : ""}
            <Show when={player.current() || !displayed()}>{status()}</Show>
          </small>
          <Show when={playbackTransport(state())}>
            {(transport) => <small>{transport()}</small>}
          </Show>
        </span>
      </div>
      <Feedback error persistent class="playback-feedback" message={issue()} />
      <PlayerTransport
        controls={
          <>
            <button
              class="icon-button"
              disabled={disabled()}
              aria-label={t("Lecture aléatoire")}
              title={t("Lecture aléatoire")}
              aria-pressed={state().shuffled}
              onClick={() => void player.action("shuffle", !state().shuffled)}
            >
              <Icon name="shuffle" />
            </button>
            <button
              class="icon-button"
              disabled={!player.canStep(-1)}
              aria-label={t("Morceau précédent")}
              onClick={() => void player.action("previous")}
            >
              <Icon name="previous" />
            </button>

            <div class="play-control">
              <PlayButton
                class="play-button"
                disabled={!player.canTogglePlayback()}
                label={
                  toggleAction() === "pause"
                    ? t("Mettre en pause")
                    : toggleAction() === "resume"
                      ? t("Reprendre la lecture")
                      : t("Lancer la lecture")
                }
                onClick={() => void player.togglePlayback()}
                state={toggleAction() === "pause" ? "pause" : "play"}
              />
              <button
                class="icon-button transport-stop"
                disabled={
                  player.busy() ||
                  !["playing", "paused", "connecting", "ended", "error"].includes(state().status)
                }
                aria-label={t("Arrêter la lecture")}
                onClick={() => void player.action("stop")}
              >
                <Icon name="stop" />
              </button>
            </div>
            <button
              class="icon-button"
              disabled={!player.canStep(1)}
              aria-label={t("Morceau suivant")}
              onClick={() => void player.action("next")}
            >
              <Icon name="next" />
            </button>
            <button
              class="icon-button"
              disabled={repeatDisabled(
                state().status,
                player.busy(),
                player.ready(),
                state().device === "@hqplayer",
              )}
              aria-label={t("Répétition")}
              aria-pressed={state().repeat !== "off"}
              title={t(
                state().repeat === "one"
                  ? "Répéter le morceau"
                  : state().repeat === "all"
                    ? "Répéter la sélection"
                    : "Répétition désactivée",
              )}
              onClick={() =>
                void player.action(
                  "repeat",
                  state().repeat === "off" ? "all" : state().repeat === "all" ? "one" : "off",
                )
              }
            >
              <Icon name={state().repeat === "one" ? "repeat-one" : "repeat"} />
            </button>
          </>
        }
        timeline={
          <div
            class="playback-progress"
            classList={{ "playback-progress-inactive": !timelineVisible() }}
            aria-hidden={!timelineVisible()}
          >
            <small>{time(position())}</small>
            <WaveformSeek />
            <DurationToggle
              duration={state().duration_ms}
              position={position()}
              remaining={player.remaining()}
              onToggle={player.toggleTime}
            />
          </div>
        }
      />
      <div class="player-options">
        <PlaybackViewLink
          available={
            ["playing", "paused"].includes(player.visualState().status) ||
            externalActive() ||
            !!props.playbackView
          }
          playing={
            radioActive()
              ? library.radio.status() === "playing"
              : player.visualState().status === "playing"
          }
          current={!!props.playbackView}
        />
        <PlayerAudioSettings
          onOpenChange={setAudioOpen}
          disabled={externalActive()}
          onOpen={() => {
            if (!player.outputs().length) void player.discover();
          }}
        >
          <div class="audio-output-row">
            <label class="audio-output-label">
              <span>{t("Sortie audio")}</span>{" "}
              <ChoiceSelect
                label={t("Sortie audio")}
                disabled={
                  (!isNative() && !player.ready()) ||
                  player.busy() ||
                  player.outputProfiles.busy() ||
                  player.discovering()
                }
                value={player.device()}
                onFocus={() => {
                  if (!player.outputs().length) void player.discover();
                }}
                onChange={(value) => void player.chooseOutput(value)}
                options={[
                  {
                    value: "",
                    label: t(
                      dop()
                        ? "Choisir un DAC compatible DoP"
                        : direct()
                          ? "Choisir un DAC USB pour le PCM entier"
                          : "Sortie système",
                    ),
                    disabled: direct(),
                  },
                  ...player
                    .outputs()
                    .filter((output) => !direct() || output.id !== "@hqplayer")
                    .map((output) => ({
                      value: output.id,
                      label:
                        (output.airplay ? `AirPlay · ${output.name}` : output.name) +
                        (output.default ? t(" (par défaut)") : ""),
                    })),
                  ...(player.outputUnavailable()
                    ? [
                        {
                          value: player.device(),
                          label: t("Sortie audio indisponible ou déconnectée."),
                          disabled: true,
                        },
                      ]
                    : []),
                ]}
              />
            </label>
            <RefreshButton
              identity={refreshIdentity()}
              class="audio-output-refresh"
              label={t("Actualiser les sorties audio")}
              busy={player.discovering()}
              disabled={(!isNative() && !player.ready()) || player.busy()}
              onCancel={player.cancelDiscovery}
              onRefresh={() => player.discover()}
            />
          </div>
          <ReceiverActions
            airplay={
              <Show when={props.airplay}>{(route) => <AirPlayControl route={route()} />}</Show>
            }
            chromecast={
              <ChromecastControl
                video={preparedVideo()}
                nativePresentation={props.airplay === "presentation"}
              />
            }
          />
          <Show when={isNative() && audioOpen()}>
            <OutputProfilesView
              compact
              model={player.outputProfiles}
              disabled={player.busy() || player.isCd() || player.device() === "@hqplayer"}
            />
          </Show>
          <PlaybackModeSelect
            policy={player.policy()}
            busy={player.busy() || player.outputProfiles.busy()}
            web={webEnabled()}
            cd={player.isCd()}
            hq={player.device() === "@hqplayer"}
            hqAvailable={player.outputs().some((output) => output.id === "@hqplayer")}
            onSetupHq={() => {
              window.location.hash = "#/settings/playback";
            }}
            onChange={(value) => {
              void player.chooseMode(value).then(() => {
                if (player.policy() === value && !player.outputs().length) void player.discover();
              });
            }}
          />

          <Show when={player.policy() === "dsp" && player.device() !== "@hqplayer"}>
            <PlaybackNormalizationSelect
              value={player.dsp().normalize}
              disabled={player.busy() || playbackDspOutput(library, isNative()) !== "local"}
              onChange={(normalize) => void player.chooseDsp({ ...player.dsp(), normalize })}
            />
          </Show>
          <Show
            when={
              !direct() &&
              player.device() !== "@hqplayer" &&
              state().device !== "@hqplayer" &&
              ["playing", "paused", "connecting"].includes(state().status) &&
              !player.isCd()
            }
          >
            <small>{t("Mode appliqué aux prochaines pistes, sans interrompre la lecture.")}</small>
          </Show>
          <Show when={dop()}>
            <small>
              {t(
                "DoP transmet uniquement le DSD64/128/256/512 non compressé mono/stéréo. Choisissez un DAC compatible ; volume au DAC, aucun DSP ni fondu. Les autres fichiers sont refusés sans repli PCM.",
              )}
            </small>
          </Show>
          <Show when={player.policy() === "bit-perfect"}>
            <small>
              {t(
                "PCM entier : FLAC/WAV mono ou stéréo, à la fréquence et à la précision d’origine. Ce mode réserve un DAC USB compatible sous macOS. Les haut-parleurs intégrés et le Bluetooth ne sont pas pris en charge sur cette route. Aucun DSP, normalisation ni volume logiciel ; réglez le volume sur le DAC.",
              )}
            </small>
          </Show>
          <label>
            {t("Fondu entre les pistes")} · {player.crossfade() / 1000} s
            <input
              type="range"
              min="0"
              max="10000"
              step="500"
              value={player.crossfade()}
              disabled={
                webEnabled() ||
                !player.ready() ||
                player.busy() ||
                player.device() === "@hqplayer" ||
                player.isCd() ||
                player.policy() !== "dsp"
              }
              aria-label={t("Durée du fondu")}
              onInput={(event) => void player.chooseCrossfade(Number(event.currentTarget.value))}
            />
          </label>
          <Show when={!webEnabled()}>
            <small>{t("Activez le mode DSP pour utiliser le fondu.")}</small>
          </Show>
          <Show when={!webEnabled() || webMode() === "personal"}>
            <NetworkAudio />
          </Show>
        </PlayerAudioSettings>
        <button
          class="speaker-button"
          disabled={player.policy() === "bit-perfect" || player.busy()}
          aria-label={muted() ? t("Rétablir le son") : t("Couper le son")}
          aria-pressed={muted()}
          onClick={() => void player.toggleMute()}
        >
          <Icon name={muted() ? "muted" : "volume"} />
        </button>
        <input
          type="range"
          min="0"
          max="1"
          step="0.01"
          value={direct() ? 1 : state().volume}
          aria-label={t("Volume")}
          disabled={direct()}
          title={
            direct()
              ? t("Volume contrôlé par le périphérique en lecture à bits originaux")
              : undefined
          }
          onInput={(e) => void player.volume(Number(e.currentTarget.value))}
        />
      </div>
    </footer>
  );
}

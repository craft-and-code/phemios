import { DeviceVolume } from "./DeviceVolume";
import { ConvolutionImportView } from "./ConvolutionImportView";
import { OutputProfilesView } from "./OutputProfilesView";
import "./OutputProfiles.css";
import { createMemo, createSignal, Show } from "solid-js";
import { DspFeedback, ProfileEditor } from "../../packages/ui";
import { useLibrary } from "../library/context";
import { isNative, playbackProfile } from "../platform/desktop";
import { t } from "../i18n";
import { PlaybackDspView } from "./PlaybackDspView";
import { PlaybackDspBasics } from "./PlaybackDspBasics";
import { PlaybackEqualizer } from "./PlaybackEqualizer";
import { PlaybackPresets } from "./PlaybackPresets";
import { AlbumDspSettings } from "./AlbumDspSettings";
import { createCatalogueEntity } from "../library/demand-catalogue";
import { createPlaybackDspScope, playbackDspOutput } from "./playback-dsp-scope";
import { createDspLabels } from "./playbackDspLabels";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
/** Central renderer host: every DSP operation still uses Aède's existing profile services. */
export function PlaybackDsp(props: { albumReference?: string | undefined }) {
  const library = useLibrary(),
    player = library.player,
    labels = createDspLabels();
  const scope = createMemo(createPlaybackDspScope(player));
  const output = () => playbackDspOutput(library, isNative());
  const disabled = () => output() !== "local" || player.busy() || player.outputProfiles.busy();
  const unavailable = () => {
    switch (output()) {
      case "network":
        return t(
          "Le lecteur réseau reçoit le fichier original. Les réglages DSP s’appliquent à la lecture locale.",
        );
      case "web":
        return t("Les réglages DSP nécessitent l’application desktop.");
      case "stream":
        return t(
          "La radio et les podcasts utilisent la sortie multimédia de l’application. Les réglages DSP s’appliquent aux pistes de la bibliothèque.",
        );
      case "cd":
        return t("Ces réglages ne s’appliquent pas à la lecture directe d’un CD audio.");
      case "hqplayer":
        return t(
          "HQPlayer assure le traitement de cette sortie. Choisissez une sortie DSP locale pour utiliser ces réglages.",
        );
      case "off":
        return t(
          "Le DSP est désactivé pour cette sortie. Activez le mode DSP pour appliquer ces réglages.",
        );
      default:
        return "";
    }
  };
  const requestedAlbum = createCatalogueEntity("albums", () => props.albumReference);
  const album = () =>
    props.albumReference
      ? requestedAlbum.current()
      : !player.isCd() && player.current()?.album?.reference.startsWith("release:")
        ? player.current()?.album
        : undefined;
  const hasFeedback = () =>
    output() === "local" &&
    player.visualState().dsp_processing_active &&
    !!(
      player.visualState().protection ||
      player.visualState().dsp_feedback ||
      player.visualState().preventive_headroom ||
      player.visualState().playback_evidence ||
      player.visualState().dsp_guarded_samples
    );
  return (
    <>
      <Feedback error persistent message={player.error()} />
      <PlaybackDspView
        unavailable={unavailable()}
        canActivate={output() === "off" && !player.busy()}
        onActivate={() => void player.choosePolicy("dsp")}
        basics={
          <>
            <PlaybackDspBasics
              value={player.dsp()}
              guardedSamples={
                output() === "local" &&
                player.visualState().status === "playing" &&
                player.visualState().dsp_processing_active
                  ? (player.visualState().dsp_feedback?.guarded_samples ??
                    player.visualState().dsp_guarded_samples)
                  : undefined
              }
              crossfade={player.crossfade()}
              disabled={disabled()}
              onChange={(value) => void player.chooseDsp(value)}
              onCrossfade={(value) => void player.chooseCrossfade(value)}
            />
            <Show when={isNative()}>
              <DeviceVolume />
            </Show>
          </>
        }
        presets={
          <Show when={isNative()}>
            <OutputProfilesView
              model={player.outputProfiles}
              disabled={player.busy() || player.isCd() || player.device() === "@hqplayer"}
            />
            <details>
              <summary>{t("Bibliothèque de préréglages")}</summary>
              <PlaybackPresets disabled={disabled()} />
            </details>
          </Show>
        }
        editor={
          <Show when={isNative()}>
            <PlaybackEqualizer disabled={disabled()} />
          </Show>
        }
        impulse={
          <ConvolutionImportView
            impulse={player.state().convolution}
            disabled={disabled()}
            onImport={() => void player.importImpulse()}
            onRemove={() => void player.clearImpulse()}
          />
        }
        document={
          <ProfileEditor
            scope={scope()}
            disabled={disabled()}
            read={() => player.readProfile()}
            validate={(text) => playbackProfile(text)}
            commit={(text) => player.chooseProfile(text)}
            labels={{
              title: t("Document JSON du profil — avancé"),
              load: t("Charger le profil courant"),
              apply: t("Appliquer à la lecture"),
              import: t("Importer un profil JSON"),
              tooLarge: t("Le profil dépasse 4 Mio."),
            }}
          />
        }
        album={
          album() ? (
            <>
              <p class="muted">{album()!.title}</p>
              <Show
                when={library.sessionFor(album()!.reference)}
                fallback={
                  <p>
                    {t(
                      "Connectez cette bibliothèque pour enregistrer une correction personnelle d’album.",
                    )}
                  </p>
                }
              >
                <AlbumDspSettings reference={album()!.reference} />
              </Show>
            </>
          ) : undefined
        }
        feedback={
          hasFeedback() ? (
            <>
              <DspFeedback
                evidence={player.visualState().playback_evidence}
                value={
                  player.visualState().status === "playing"
                    ? player.visualState().dsp_feedback
                    : null
                }
                label={(text) => labels()[text] ?? text}
              />
              <Show when={!player.visualState().dsp_feedback && player.visualState().protection}>
                {(protection) => (
                  <p>
                    {t(
                      "Marge appliquée : {0} dB · réduction actuelle : {1} dB · maximum : {2} dB",
                      Math.round((protection().headroom_db ?? 0) * 10) / 10,
                      Math.round(protection().reduction_db * 10) / 10,
                      Math.round(protection().maximum_reduction_db * 10) / 10,
                    )}{" "}
                    ·{" "}
                    {protection().measured
                      ? t("Crête issue des analyses FlacCompagnon.")
                      : t("Crête inconnue : marge prudente.")}
                  </p>
                )}
              </Show>
              <Show when={player.visualState().preventive_headroom}>
                {(headroom) => (
                  <p>
                    {t(
                      "Marge préventive : {0} dB · {1}",
                      headroom().gain_db.toFixed(1),
                      headroom().measured
                        ? t("Analyse FlacCompagnon actuelle")
                        : t("Pic inconnu : réserve prudente"),
                    )}
                  </p>
                )}
              </Show>
              <Show when={(player.visualState().dsp_guarded_samples ?? 0) > 0}>
                <p>
                  {t(
                    "La garde finale a écrêté {0} échantillons. Réduisez le gain ou activez la protection true peak.",
                    player.visualState().dsp_guarded_samples,
                  )}
                </p>
              </Show>
            </>
          ) : undefined
        }
      />
    </>
  );
}

/** One reset uses the canonical shared profile; the playback toolbar owns its placement. */
export function PlaybackDspReset() {
  const library = useLibrary(),
    player = library.player,
    [resetting, setResetting] = createSignal(false);
  return (
    <ActionButton
      type="button"
      icon="refresh"
      aria-label={t("Réinitialiser")}
      title={t("Réinitialiser les réglages globaux")}
      class="dsp-reset"
      busy={resetting()}
      disabled={player.busy() || playbackDspOutput(library, isNative()) !== "local"}
      onClick={() => {
        setResetting(true);
        void player.resetDsp().finally(() => setResetting(false));
      }}
    >
      {t("Réinitialiser")}
    </ActionButton>
  );
}

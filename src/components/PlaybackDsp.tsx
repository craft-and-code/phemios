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
import { createPlaybackDspScope } from "./playback-dsp-scope";
import { createDspLabels } from "./playbackDspLabels";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
/** Central renderer host: every DSP operation still uses Aède's existing profile services. */
export function PlaybackDsp(props: { albumReference?: string | undefined }) {
  const library = useLibrary(),
    player = library.player,
    labels = createDspLabels();
  const scope = createMemo(createPlaybackDspScope(player));
  const enabled = () =>
    player.policy() === "dsp" && player.device() !== "@hqplayer" && !player.isCd();
  const disabled = () => !isNative() || !enabled() || player.busy();
  const unavailable = () =>
    !isNative()
      ? t("Les réglages DSP nécessitent l’application desktop.")
      : player.isCd()
        ? t("Ces réglages ne s’appliquent pas à la lecture directe d’un CD audio.")
        : player.device() === "@hqplayer"
          ? t(
              "HQPlayer assure le traitement de cette sortie. Choisissez une sortie DSP locale pour utiliser ces réglages.",
            )
          : !enabled()
            ? t(
                "Le DSP est désactivé pour cette sortie. Activez le mode DSP pour appliquer ces réglages.",
              )
            : "";
  const album = () =>
    props.albumReference
      ? library.albums().find((row) => row.reference === props.albumReference)
      : !player.isCd() && player.current()?.album?.reference.startsWith("release:")
        ? player.current()?.album
        : undefined;
  const hasFeedback = () =>
    player.state().dsp_processing_active &&
    !!(
      player.state().protection ||
      player.state().dsp_feedback ||
      player.state().preventive_headroom ||
      player.state().playback_evidence ||
      player.state().dsp_guarded_samples
    );
  return (
    <>
      <Feedback error persistent message={player.error()} />
      <PlaybackDspView
        enabled={enabled()}
        unavailable={unavailable()}
        canActivate={
          isNative() &&
          !player.busy() &&
          !player.isCd() &&
          player.device() !== "@hqplayer" &&
          player.policy() !== "dsp"
        }
        onActivate={() => void player.choosePolicy("dsp")}
        basics={
          <PlaybackDspBasics
            value={player.dsp()}
            crossfade={player.crossfade()}
            disabled={disabled()}
            onChange={(value) => void player.chooseDsp(value)}
            onCrossfade={(value) => void player.chooseCrossfade(value)}
          />
        }
        presets={
          <Show when={isNative()}>
            <PlaybackPresets />
          </Show>
        }
        editor={
          <Show when={isNative()}>
            <PlaybackEqualizer />
          </Show>
        }
        impulse={
          <details class="dsp-impulse-editor">
            <summary>{t("Réponse de correction WAV")}</summary>
            <p class="muted">
              {t(
                "La convolution applique un filtre de correction préparé pour vos enceintes ou votre casque.",
              )}
            </p>
            <p>
              {player.state().convolution
                ? t(
                    "Réponse FIR : {0} coefficients · {1} Hz",
                    player.state().convolution?.frames,
                    player.state().convolution?.sample_rate,
                  )
                : t("Aucune réponse impulsionnelle sélectionnée.")}
            </p>
            <div class="settings-actions">
              <button
                type="button"
                disabled={disabled()}
                onClick={() => void player.importImpulse()}
              >
                {t("Charger une réponse WAV…")}
              </button>
              <button
                type="button"
                disabled={disabled() || !player.state().convolution}
                onClick={() => void player.clearImpulse()}
              >
                {t("Retirer la réponse")}
              </button>
            </div>
            <p class="muted">
              {t(
                "La réponse WAV reste locale à cette session. Son gain et sa fréquence sont conservés ; elle est adaptée à la fréquence de sortie avec une limite de 65 536 coefficients par canal.",
              )}
            </p>
          </details>
        }
        document={
          <Show when={scope()} keyed>
            {(_scope) => (
              <ProfileEditor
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
            )}
          </Show>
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
                evidence={player.state().playback_evidence}
                value={player.state().status === "playing" ? player.state().dsp_feedback : null}
                label={(text) => labels()[text] ?? text}
              />
              <Show when={!player.state().dsp_feedback && player.state().protection}>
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
              <Show when={player.state().preventive_headroom}>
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
              <Show when={(player.state().dsp_guarded_samples ?? 0) > 0}>
                <p role="alert">
                  {t(
                    "La garde finale a écrêté {0} échantillons. Réduisez le gain ou activez la protection true peak.",
                    player.state().dsp_guarded_samples,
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
  const player = useLibrary().player,
    [resetting, setResetting] = createSignal(false);
  return (
    <ActionButton
      type="button"
      icon="refresh"
      aria-label={t("Réinitialiser")}
      title={t("Réinitialiser les réglages globaux")}
      class="dsp-reset"
      busy={resetting()}
      disabled={
        !isNative() ||
        player.busy() ||
        player.policy() !== "dsp" ||
        player.device() === "@hqplayer" ||
        player.isCd()
      }
      onClick={() => {
        setResetting(true);
        void player.resetDsp().finally(() => setResetting(false));
      }}
    >
      {t("Réinitialiser")}
    </ActionButton>
  );
}

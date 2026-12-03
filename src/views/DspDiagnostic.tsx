import { onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDspDiagnostic } from "../library/dsp-diagnostic";
import { audioChainBenchmark, getRuntimeInfo } from "../platform/desktop";
import { copyText } from "../platform/clipboard";
import { DspDiagnosticView } from "../components/DspDiagnosticView";
import { ChoiceSelect } from "../components/ChoiceSelect";
import { Icon } from "../components/Icon";
import { t } from "../i18n";
/** Bounded observation uses the live stream. Profiling is explicit, isolated and silent. */
export function DspDiagnostic() {
  const library = useLibrary(),
    observer = library.audioChain;
  onCleanup(observer.watch());
  const {
    duration,
    setDuration,
    running,
    measured,
    benchmark,
    busy,
    feedback,
    setFeedback,
    supported,
    start,
    stop,
    profile,
    cancelJob,
  } = createDspDiagnostic({
    observation: observer.observation,
    session: library.session,
    source: library.source,
    request: audioChainBenchmark,
    capability: async () =>
      (await getRuntimeInfo()).capabilities?.includes("audio_chain_diagnostic_v1") === true,
  });
  return (
    <DspDiagnosticView
      observation={observer.observation()}
      measurement={measured()}
      benchmark={benchmark()}
      actions={
        <button
          type="button"
          class="phemios-button phemios-button-secondary"
          onClick={() =>
            void copyText(
              Promise.resolve(
                JSON.stringify(
                  {
                    version: 1,
                    observation: observer.observation(),
                    measurement: measured(),
                    benchmark: benchmark(),
                  },
                  null,
                  2,
                ),
              ),
            )
              .then(() => setFeedback(t("Rapport copié.")))
              .catch(() => setFeedback(t("Copie impossible.")))
          }
        >
          <Icon name="copy" />
          {t("Copier le rapport")}
        </button>
      }
      feedback={
        <Show when={feedback()}>
          <p role="status">{feedback()}</p>
        </Show>
      }
      advanced={
        <div class="dsp-advanced">
          <p class="muted">
            {t(
              "Observer le flux en cours sans le modifier : réserve minimale et maximale, incidents et crêtes. La mesure s’arrête si le flux change ou se met en pause.",
            )}
          </p>
          <div class="dsp-advanced-actions">
            <ChoiceSelect
              value={duration()}
              options={[
                { value: "30", label: t("30 secondes") },
                { value: "300", label: t("5 minutes") },
                { value: "1800", label: t("30 minutes") },
              ]}
              label={t("Durée d’observation")}
              disabled={running()}
              onChange={setDuration}
            />
            <button
              type="button"
              class="phemios-button phemios-button-secondary"
              disabled={
                !running() &&
                (!observer.observation().chain ||
                  observer.observation().chain?.route === "network" ||
                  observer.observation().state !== "playing")
              }
              onClick={() => {
                if (running()) {
                  stop();
                } else start();
              }}
            >
              {running() ? t("Arrêter l’observation") : t("Observer le flux")}
            </button>
          </div>
          <Show when={running()}>
            <progress
              max={Number(duration())}
              value={(measured()?.elapsedMs ?? 0) / 1000}
              aria-label={t("Observation du flux en cours")}
            />
          </Show>
          <div class="dsp-advanced-actions">
            <button
              type="button"
              class="phemios-button phemios-button-secondary"
              disabled={
                !supported() ||
                busy() ||
                observer.observation().state !== "paused" ||
                !["catalogue", "cd"].includes(observer.observation().chain?.route ?? "")
              }
              onClick={() => void profile()}
            >
              {busy() ? t("Mesure en cours…") : t("Mesurer le coût du profil DSP")}
            </button>
            <Show when={busy()}>
              <button
                type="button"
                class="phemios-button phemios-button-secondary"
                onClick={cancelJob}
              >
                {t("Annuler")}
              </button>
            </Show>
          </div>
          <p class="muted">
            {supported()
              ? t(
                  "Banc silencieux disponible pendant une pause, à partir du dernier profil PCM Bibliothèque ou CD réellement utilisé. Aucune sortie audio n’est ouverte.",
                )
              : t("Recompilez Phémios pour activer le banc DSP natif.")}
          </p>
        </div>
      }
    />
  );
}

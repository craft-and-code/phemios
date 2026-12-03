import { For, Show, type JSX } from "solid-js";
import { t, locale } from "../i18n";
import { AudioChainStatusView, chainFormat } from "./AudioChainStatus";
import {
  effectNames,
  type AudioObservation,
  type ChainMeasurement,
  type ChainBenchmark,
} from "../library/audio-chain";
import "./DspDiagnosticView.css";
const number = (n: number | null | undefined, unit = "") =>
  n == null
    ? t("Non disponible")
    : `${n.toLocaleString(locale(), { maximumFractionDigits: Math.abs(n) < 0.01 ? 6 : Math.abs(n) < 1 ? 4 : 2 })}${unit}`;
export function DspDiagnosticView(props: {
  observation: AudioObservation;
  actions?: JSX.Element;
  measurement?: ChainMeasurement | null;
  benchmark?: ChainBenchmark | null;
  advanced?: JSX.Element;
  feedback?: JSX.Element;
}) {
  const chain = () => props.observation.chain,
    health = () => chain()?.health,
    dsp = () => chain()?.diagnostics;
  const metric = (label: string, value: () => string) => (
    <div>
      <dt>{t(label)}</dt>
      <dd>{value()}</dd>
    </div>
  );
  return (
    <div class="doctor-report-stack dsp-diagnostic">
      <section class="doctor-report-card dsp-chain-summary">
        <header>
          <div>
            <h2>
              {chain()?.live === false ? t("Dernier flux utilisé") : t("Flux réellement utilisé")}
            </h2>
            <AudioChainStatusView observation={props.observation} />
          </div>
          {props.actions}
        </header>
        <p class="muted">
          {t(
            "Observations du moteur Phémios, indépendantes du mode sélectionné. Les précisions indiquent les bits utiles du PCM. Aucune mesure physique du DAC ou du récepteur distant.",
          )}
        </p>
        <Show when={chain()}>
          {(c) => (
            <>
              <dl class="dsp-metrics">
                {metric(
                  "Source",
                  () =>
                    ({
                      catalogue: t("Bibliothèque"),
                      cd: "CD",
                      media: t("Média intégré"),
                      integer: t("PCM entier"),
                      dop: "DSD / DoP",
                      network: t("Sortie réseau"),
                    })[c().route],
                )}
                {metric(c().scope === "original_file" ? "Source" : "Format PCM décodé", () =>
                  c().scope === "original_file" ? t("Fichier d’origine") : chainFormat(c().input),
                )}
                {metric("Format envoyé", () => chainFormat(c().output))}
                {metric("Calcul interne", () =>
                  c().precision === 64 ? t("Virgule flottante 64 bits") : t("DSP contourné"),
                )}
              </dl>
              <Show when={c().route === "network"}>
                <p class="muted">
                  {t(
                    c().scope === "prepared_pcm"
                      ? "Mesures de préparation du flux transmis ; traitements du récepteur non mesurés."
                      : "Fichier d’origine transmis ; le bit-perfect du récepteur n’est pas mesuré.",
                  )}
                </p>
                <dl class="dsp-metrics">
                  {metric("Octets envoyés (plages répétées incluses)", () => number(c().bytesSent))}
                  {metric("Trames préparées", () => number(c().renderedFrames))}
                </dl>
              </Show>
              <div class="dsp-effects">
                <strong>{t("Traitements observés")}</strong>
                <Show
                  when={c().effects.length}
                  fallback={
                    <span>
                      {c().precision === 64
                        ? t("Aucun effet actif · parcours neutre")
                        : t("Transport direct")}
                    </span>
                  }
                >
                  <For each={c().effects}>
                    {(e) => <span class="dsp-effect">{t(effectNames[e]!)}</span>}
                  </For>
                </Show>
              </div>
            </>
          )}
        </Show>
      </section>
      <section class="doctor-report-card">
        <h2>{t("Tampons, délais et protection")}</h2>
        <dl class="dsp-metrics">
          {metric("Réserve audio", () =>
            number(
              health() ? (health()!.queued_frames * 1000) / health()!.sample_rate : null,
              " ms",
            ),
          )}
          {metric("Capacité du tampon", () =>
            number(
              health() ? (health()!.capacity_frames * 1000) / health()!.sample_rate : null,
              " ms",
            ),
          )}
          {metric("Trames manquantes", () => number(health()?.underrun_frames))}
          {metric("Incidents du pilote", () => number(health()?.driver_xruns))}
          {metric("Délai déclaré par le pilote", () =>
            number(health()?.device_latency?.delay_ms, " ms"),
          )}
          {metric("Délai du limiteur", () =>
            number(
              dsp() ? (dsp()!.limiter_latency_frames * 1000) / dsp()!.sample_rate : null,
              " ms",
            ),
          )}
          {metric("Quantum de convolution", () =>
            number(
              dsp() ? (dsp()!.convolution_quantum_frames * 1000) / dsp()!.sample_rate : null,
              " ms",
            ),
          )}
          {metric("Réserve de gain préventive", () => number(dsp()?.preventive_headroom_db, " dB"))}
          {metric("Réduction maximale du limiteur", () =>
            number(dsp()?.limiter?.maximum_reduction_db, " dB"),
          )}
          {metric("Échantillons protégés", () => number(dsp()?.guarded_samples))}
          {metric("Crête PCM depuis l’ouverture (paire avant)", () => {
            const p = dsp()?.output_peak_dbfs.filter((n): n is number => n !== null);
            return number(p?.length ? Math.max(...p) : null, " dBFS");
          })}
        </dl>
        <p class="muted">
          {t(
            "Les délais connus ne représentent pas la latence totale. Le réseau, l’encodage et le récepteur TV ne sont pas chronométrés. Les compteurs appartiennent au flux ouvert ; les crêtes concernent le PCM produit.",
          )}
        </p>
      </section>
      <section class="doctor-report-card">
        <h2>{t("Mesures avancées")}</h2>
        {props.advanced}
        {props.feedback}
        <Show when={props.measurement}>
          {(m) => (
            <dl class="dsp-metrics" aria-label={t("Observation du flux")}>
              {metric("Durée observée", () => number(m().elapsedMs / 1000, " s"))}
              {metric("Échantillons de télémétrie", () => number(m().samples))}
              {metric(
                "Réserve minimale / maximale",
                () => `${number(m().minBufferMs, " ms")} / ${number(m().maxBufferMs, " ms")}`,
              )}
              {metric("Trames manquantes pendant l’observation", () => number(m().missingFrames))}
              {metric("Incidents du pilote pendant l’observation", () => number(m().xruns))}
              {metric("Crête cumulée du flux (paire avant)", () => number(m().peakDbfs, " dBFS"))}
              {metric("Réduction du limiteur échantillonnée", () => number(m().reductionDb, " dB"))}
            </dl>
          )}
        </Show>
        <Show when={props.benchmark}>
          {(b) => (
            <div class="dsp-benchmark">
              <h3>{t("Banc synthétique du profil global observé")}</h3>
              <p class="muted">
                {t(
                  "Signal de 125 ms à 997 Hz, calculé hors lecture avec les mêmes algorithmes DSP. Décodage, normalisation mesurée, correction propre à l’album, fondu entre pistes, réseau et conversion finale exclus. Les étapes isolées ne s’additionnent pas. Le tampon indiqué ne mesure pas la mémoire totale du DSP.",
                )}
              </p>
              <div
                class="dsp-table-scroll"
                tabIndex={0}
                role="region"
                aria-label={t("Mesures du profil DSP")}
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">{t("Étape")}</th>
                      <th scope="col">{t("Préparation")}</th>
                      <th scope="col">{t("Calcul")}</th>
                      <th scope="col">{t("Temps / audio")}</th>
                      <th scope="col">{t("Bloc médian / P95 / P99")}</th>
                      <th scope="col">{t("Bloc maximal")}</th>
                      <th scope="col">{t("Fin")}</th>
                      <th scope="col">{t("Tampon d’entrée")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    <For each={b().stages}>
                      {(s) => (
                        <tr>
                          <th scope="row">
                            {t(
                              s.stage === "chain"
                                ? "Profil global"
                                : s.stage === "source"
                                  ? "Source seule"
                                  : effectNames[s.stage]!,
                            )}
                          </th>
                          <td>{number(s.setupMs, " ms")}</td>
                          <td>{number(s.processingMs, " ms")}</td>
                          <td>
                            {number(
                              s.audioMs ? ((s.processingMs + s.finishMs) / s.audioMs) * 100 : null,
                              " %",
                            )}
                          </td>
                          <td>
                            {number(s.medianBlockMs, " ms")} / {number(s.p95BlockMs, " ms")} /{" "}
                            {number(s.p99BlockMs, " ms")}
                          </td>
                          <td>{number(s.maximumBlockMs, " ms")}</td>
                          <td>{number(s.finishMs, " ms")}</td>
                          <td>{number(s.inputBufferBytes / 1024, " Kio")}</td>
                        </tr>
                      )}
                    </For>
                  </tbody>
                </table>
              </div>
              <Show when={b().softwareChain}>
                {(software) => (
                  <>
                    <h3>{t("Chaîne logicielle complète")}</h3>
                    <p class="muted">
                      {t(
                        "Une seconde de WAV 64 bits au format PCM observé, décodée puis traitée et convertie dans le format de sortie réellement ouvert. Essai silencieux, sans périphérique. La mémoire totale et la latence physique ne sont pas mesurées ici.",
                      )}
                    </p>
                    <dl class="dsp-metrics" aria-label={t("Chaîne logicielle complète")}>
                      {metric("Durée audio traitée", () => number(software().audioMs, " ms"))}
                      {metric("Décodage", () => number(software().decodeMs, " ms"))}
                      {metric("DSP", () => number(software().dspMs, " ms"))}
                      {metric("File PCM et conversion finale", () =>
                        number(software().queueConversionMs, " ms"),
                      )}
                      {metric("Temps total de l’essai", () => number(software().wallMs, " ms"))}
                      {metric("Temps de traitement / durée audio", () =>
                        number(
                          ((software().decodeMs +
                            software().dspMs +
                            software().queueConversionMs +
                            software().finishMs) /
                            software().audioMs) *
                            100,
                          " %",
                        ),
                      )}
                      {metric(
                        "Format de conversion finale",
                        () =>
                          `${software().output.sampleFormat.toUpperCase()} · ${software().output.rate.toLocaleString(locale())} Hz · ${software().output.channels} ${t("canaux")}`,
                      )}
                      {metric(
                        "Trames décodées / produites",
                        () =>
                          `${number(software().inputFrames)} / ${number(software().outputFrames)}`,
                      )}
                      {metric("Bloc maximal hors décodage", () =>
                        number(software().maximumBlockMs, " ms"),
                      )}
                    </dl>
                  </>
                )}
              </Show>
            </div>
          )}
        </Show>
      </section>
    </div>
  );
}

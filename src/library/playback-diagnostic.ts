import { t, locale } from "../i18n";
import { errorMessage, isAedeConnectionError } from "./aede-availability";
import type { PlaybackState } from "./playback-state";
import type { PlaybackConnection } from "./playback-diagnostic-connection";

export type DiagnosticTone = "ok" | "warning" | "unavailable";
export interface PlaybackDiagnosticSection {
  id: string;
  title: string;
  tone: DiagnosticTone;
  summary: string;
  fields: readonly { label: string; value: string }[];
  advice?: string;
  action?: { label: string; href: string };
}
export interface PlaybackDiagnosticInput {
  source: string;
  session: boolean;
  connection?: PlaybackConnection | undefined;
  connectionError: string;
  checking: boolean;
  localRunning?: boolean | undefined;
  state: PlaybackState;
  selectedPolicy: string;
  normalization: string;
  outputName?: string | undefined;
  playbackSource: string;
  playbackError: string;
  external?: { name: string; status: PlaybackState["status"]; error: string } | undefined;
}
export const diagnosticToneLabel = (tone: DiagnosticTone) =>
  t({ ok: "OK", warning: "À vérifier", unavailable: "Indisponible" }[tone]);
const mode = (policy?: string) =>
  ({
    hqplayer: "HQPlayer",
    dsp: t("DSP"),
    "without-effects": t("Sans DSP"),
    dop: t("DSD via DoP"),
    "bit-perfect": t("PCM entier"),
  })[policy ?? ""] ?? t("Non renseigné");
const field = (label: string, value: string) => ({ label: t(label), value });
const audioAction = () => ({
  label: t("Ouvrir les réglages de lecture"),
  href: "#/settings/playback",
});
const connectedAction = () => ({ label: t("Ouvrir les bibliothèques"), href: "#/settings" });
const number = (n: number, unit: string) => `${n.toLocaleString(locale())} ${unit}`;

/** Keep all four stages on one snapshot so route changes cannot borrow another stream’s observations.
 * This projection formats existing evidence; format negotiation and DSP calculations stay in Aède. */
export function playbackDiagnostic(input: PlaybackDiagnosticInput): PlaybackDiagnosticSection[] {
  const s = input.state,
    conn = input.connection,
    external = input.external;
  const observed = !external && s.policy !== "hqplayer" && ["playing", "paused"].includes(s.status);
  const currentError = errorMessage(external ? external.error : input.playbackError || s.error);
  const status = external?.status ?? s.status;
  const stateLabel = t(
    {
      idle: "À l’arrêt",
      connecting: "Connexion du flux audio…",
      playing: "Lecture",
      paused: "En pause",
      ended: "Fin de la sélection",
      error: "Lecture interrompue",
    }[status],
  );
  const connection: PlaybackDiagnosticSection = {
    id: "connection",
    title: t("Connexion à Aède"),
    tone: "unavailable",
    summary: input.checking
      ? t("Vérification de la connexion…")
      : t("Aucun compte connecté à cette bibliothèque."),
    fields: [field("Bibliothèque vérifiée", input.source)],
    action: connectedAction(),
  };
  if (input.localRunning === false && !input.session)
    connection.summary = t("Le moteur Aède local est arrêté.");
  if (input.session && !input.checking && !conn && !input.connectionError)
    connection.summary = t("La connexion n’a pas encore été vérifiée.");
  if (conn) {
    connection.tone = conn.api === 1 && conn.catalogLoaded ? "ok" : "warning";
    connection.summary =
      conn.api !== 1
        ? t("Version de l’API Aède incompatible.")
        : conn.catalogLoaded
          ? t("Serveur joignable, session confirmée et bibliothèque chargée.")
          : t("Session confirmée, bibliothèque non chargée.");
    connection.fields = [
      ...connection.fields,
      field("API Aède", String(conn.api)),
      field("Vérifié le", new Date(conn.checkedAt).toLocaleString(locale())),
      ...(conn.versions
        ? [
            field("Version Aède", conn.versions.aede),
            field("Version Analyse", conn.versions.flaccompagnon),
          ]
        : []),
    ];
    if (conn.api !== 1)
      connection.advice = t(
        "Mettez à jour Phémios et Aède pour utiliser des versions compatibles.",
      );
  }
  if (input.connectionError) {
    connection.tone = "warning";
    connection.summary = errorMessage(input.connectionError);
    connection.advice = isAedeConnectionError(input.connectionError)
      ? t("Vérifiez qu’Aède est démarré, puis l’adresse, le port et la connexion réseau.")
      : [
            t("Aède est occupé. Réessayez dans quelques instants."),
            t(
              "Aède est temporairement occupé à vérifier les connexions. Réessayez dans quelques instants.",
            ),
          ].includes(errorMessage(input.connectionError))
        ? t(
            "Attendez quelques instants puis actualisez ce rapport ; aucune lecture n’est relancée automatiquement.",
          )
        : t(
            "Vérifiez la connexion du compte dans les préférences ; le journal conserve les refus techniques.",
          );
  }
  const source: PlaybackDiagnosticSection = {
    id: "source",
    title: t("Source et décodage"),
    tone:
      currentError || status === "error"
        ? "warning"
        : ["playing", "paused"].includes(status)
          ? "ok"
          : "unavailable",
    summary: currentError || stateLabel,
    fields: [
      field("Origine de la lecture", external?.name ?? input.playbackSource),
      field("État du lecteur", stateLabel),
    ],
    ...(currentError
      ? {
          advice: t(
            "Consultez le dernier refus technique et vérifiez le format ainsi que la sortie sélectionnée.",
          ),
          action: audioAction(),
        }
      : {}),
  };
  const evidence = observed ? s.playback_evidence : undefined;
  if (evidence?.source) {
    source.fields = [...source.fields, field("Codec décodé", evidence.source.codec)];
    if (
      [
        evidence.source.structure,
        evidence.source.container_checksum,
        evidence.source.decoded_digest.status,
      ].includes("failed")
    ) {
      source.tone = "warning";
      source.summary = t("Un contrôle du flux source a échoué.");
      source.advice = t(
        "Contrôlez le fichier avec le bouclier d’intégrité avant de relancer la lecture.",
      );
    }
  }
  if (observed && s.source_rate)
    source.fields = [...source.fields, field("Fréquence DSD source", number(s.source_rate, "Hz"))];
  const processing: PlaybackDiagnosticSection = {
    id: "processing",
    title: t("Traitements et transport"),
    tone: "unavailable",
    summary: external
      ? t(
          "Cette lecture utilise une autre route audio ; les mesures du lecteur PCM local ne lui sont pas attribuées.",
        )
      : !observed
        ? t("Les traitements ouverts seront renseignés pendant une lecture.")
        : s.transport === "dop" || s.transport === "integer"
          ? t("Transport original, sans traitement PCM local.")
          : s.dsp_processing_active === true
            ? t("Traitements PCM actifs, confirmés par le moteur.")
            : s.dsp_processing_active === false
              ? t("Aucun traitement PCM signalé par le moteur.")
              : t("L’état des traitements n’est pas exposé par ce moteur."),
    fields: [field("Mode choisi", mode(input.selectedPolicy))],
    action: audioAction(),
  };
  if (observed) {
    if (s.policy) processing.fields = [...processing.fields, field("Mode ouvert", mode(s.policy))];
    if (s.transport)
      processing.fields = [
        ...processing.fields,
        field(
          "Transport constaté",
          { pcm: "PCM", dop: "DSD via DoP", integer: t("PCM entier") }[s.transport],
        ),
      ];
    if (s.dsp_processing_active !== undefined || s.transport === "dop" || s.transport === "integer")
      processing.tone = "ok";
    if (s.policy === "dsp")
      processing.fields = [
        ...processing.fields,
        field(
          "Normalisation choisie",
          t(
            { off: "Désactivée", track: "Piste", album: "Album" }[input.normalization] ??
              "Non renseigné",
          ),
        ),
      ];
    if (s.dsp_feedback?.source_gain_db != null)
      processing.fields = [
        ...processing.fields,
        field("Gain source appliqué", `${s.dsp_feedback.source_gain_db.toFixed(1)} dB`),
      ];
  }
  if (observed && s.policy && s.policy !== input.selectedPolicy) {
    processing.tone = "warning";
    processing.summary = t("Le mode ouvert diffère du mode choisi.");
    processing.advice = t(
      "Un changement peut être en cours. Si l’écart persiste, arrêtez puis relancez la lecture avec la sortie souhaitée.",
    );
  }
  if (evidence?.transport?.status === "failed") {
    processing.tone = "warning";
    processing.summary = t("Le contrôle du transport audio a échoué.");
    processing.advice = t(
      "Vérifiez la connexion à Aède et consultez le journal avant un nouvel essai.",
    );
  }
  const output = evidence?.output;
  const underruns = observed ? Math.max(s.underrun_frames ?? 0, output?.underrun_frames ?? 0) : 0;
  const outputSection: PlaybackDiagnosticSection = {
    id: "output",
    title: t("Sortie audio et tampons"),
    tone: output ? "ok" : "unavailable",
    summary: external
      ? t("La sortie de cette route n’est pas mesurée par le lecteur PCM local.")
      : !observed
        ? t("Aucune mesure de sortie pour une lecture en cours.")
        : output
          ? t("Observations du flux logiciel depuis son ouverture.")
          : t("Ce moteur ne fournit pas de mesure des tampons pour cette route."),
    fields: external
      ? []
      : [
          field(
            observed ? "Sortie ouverte" : "Sortie choisie",
            input.outputName ?? t("Nom de sortie indisponible"),
          ),
        ],
    action: audioAction(),
  };
  if (observed && s.sample_rate > 0)
    outputSection.fields = [
      ...outputSection.fields,
      field("Fréquence de sortie", number(s.sample_rate, "Hz")),
    ];
  const pcm =
    observed &&
    s.transport !== "integer" &&
    s.transport !== "dop" &&
    s.policy !== "bit-perfect" &&
    s.policy !== "dop";
  if (pcm)
    outputSection.fields = [
      ...outputSection.fields,
      field("Volume local", `${Math.round(s.volume * 100)} %`),
    ];
  if (output) {
    outputSection.fields = [
      ...outputSection.fields,
      field(
        "Tampon rempli / capacité",
        `${((1000 * output.queued_frames) / output.sample_rate).toFixed(0)} / ${((1000 * output.capacity_frames) / output.sample_rate).toFixed(0)} ms`,
      ),
      field("Trames audio manquantes", String(underruns)),
      field("Interruptions du pilote", String(output.driver_xruns)),
    ];
    if (output.device_latency)
      outputSection.fields = [
        ...outputSection.fields,
        field(
          "Délai de sortie estimé par le pilote",
          `${output.device_latency.delay_ms.toFixed(2)} ms`,
        ),
      ];
  }
  if (underruns || (output?.driver_xruns ?? 0) > 0) {
    outputSection.tone = "warning";
    outputSection.summary = t("Des interruptions ont été observées sur ce flux.");
    outputSection.advice = t(
      "Réduisez la charge concurrente et vérifiez le périphérique audio ; ces compteurs restent cumulés jusqu’à la fermeture du flux.",
    );
  } else if ((pcm && s.volume === 0) || (observed && s.dop_muted === true)) {
    outputSection.tone = "warning";
    outputSection.summary =
      s.dop_muted === true
        ? t("Le transport DoP est en silence.")
        : t("Le volume local est à zéro.");
    outputSection.advice = t("Réactivez le son ou remontez le volume dans le lecteur.");
  }
  return [connection, source, processing, outputSection];
}

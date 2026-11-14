import { t } from "../i18n";
import type { DiagnosticTail } from "./diagnostic-stream";

/** Retain classified refusals as process-wide history. A later generic IPC failure adds no cause. */
export function lastPlaybackDiagnosticFailure(entries: DiagnosticTail["entries"]) {
  const row = [...entries]
    .reverse()
    .find(
      ({ event }) =>
        (event.category === "http" && typeof event.status === "number" && event.status >= 400) ||
        (event.category === "request" && event.code !== "request_failed"),
    );
  if (!row) return;
  const allowed = [
    "request_limit",
    "playback_busy",
    "authentication_busy",
    "inspection_busy",
    "personal_busy",
    "store_busy",
    "album_profile_busy",
    "enrichment_playback_busy",
    "transport_error",
    "request_timeout",
    "tls_failure",
    "unauthorized",
    "authentication_expired",
    "not_connected",
    "stale_session",
    "unsupported_dsd_output",
    "decode_failed",
    "invalid_start",
    "stream_failed",
  ];
  const code =
    typeof row.event.code === "string" && allowed.includes(row.event.code)
      ? row.event.code
      : "other";
  const advice = [
    "request_limit",
    "playback_busy",
    "authentication_busy",
    "inspection_busy",
    "personal_busy",
    "store_busy",
    "album_profile_busy",
  ].includes(code)
    ? t(
        "Aède a refusé temporairement une opération faute de capacité disponible. Attendez quelques instants avant un nouvel essai.",
      )
    : code === "enrichment_playback_busy"
      ? t(
          "La préparation de lecture a été refusée pendant un enrichissement. Attendez la fin de la tâche.",
        )
      : ["transport_error", "request_timeout"].includes(code)
        ? t("Vérifiez qu’Aède est démarré, puis l’adresse, le port et la connexion réseau.")
        : code === "tls_failure"
          ? t("Vérifiez le certificat et l’adresse du serveur dans les bibliothèques.")
          : ["unauthorized", "authentication_expired", "not_connected", "stale_session"].includes(
                code,
              )
            ? t("Reconnectez le compte à la bibliothèque concernée.")
            : code === "unsupported_dsd_output"
              ? t(
                  "Le DoP nécessite une source DSD et une sortie compatible ; choisissez Sans DSP ou DSP pour une source PCM.",
                )
              : t(
                  "Consultez le journal dans Diagnostic → État de l’application pour le détail technique de ce refus.",
                );
  return { at: row.at, code, advice };
}

import { For, Show } from "solid-js";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import type { EacReport as Report, EacStatus } from "../library/eac";
import "./CatalogueRelations.css";
import "./EacReport.css";
export function eacStatus(status: EacStatus) {
  switch (status) {
    case "match":
      return t("Concordant");
    case "mismatch":
      return t("Différent");
    case "error":
      return t("Erreur signalée");
    case "unsupported":
      return t("Non comparable");
    default:
      return t("Non vérifié");
  }
}
/** Historical log declarations, current PCM and file-byte baselines remain independent. */
export function EacReport(props: {
  report: Report;
  busy: boolean;
  canVerify: boolean;
  error: string;
  progress?: { done: number; total: number } | undefined;
  onVerify: () => void;
  onCancel: () => void;
}) {
  return (
    <Show when={props.report.logs.length > 0}>
      <details class="catalogue-relation eac-report">
        <summary>{t("Contrôle d’extraction du CD")}</summary>
        <p class="muted">
          {t("Le journal décrit l’extraction d’origine. Vérifiez séparément les fichiers actuels.")}
        </p>
        <div class="eac-actions">
          <ActionButton
            icon="integrity"
            busy={props.busy}
            disabled={!props.canVerify || props.busy}
            onClick={props.onVerify}
          >
            {t("Vérifier les fichiers")}
          </ActionButton>
          <Show when={props.busy}>
            <ActionButton icon="stop" onClick={props.onCancel}>
              {t("Arrêter")}
            </ActionButton>
          </Show>
        </div>
        <Show when={props.progress}>
          {(p) => (
            <div class="eac-progress" role="status">
              <progress max={Math.max(1, p().total)} value={p().done} />
              <span>
                {p().done} / {p().total}
              </span>
            </div>
          )}
        </Show>
        <Show when={props.report.checked_at !== null && !props.report.current}>
          <p role="status">{t("Résultats périmés : les fichiers ou les journaux ont changé.")}</p>
        </Show>
        <Feedback message={props.error} error persistent />
        <For each={props.report.logs}>
          {(entry) => (
            <section class="eac-journal">
              <h3>{entry.name}</h3>
              <Show when={entry.error}>
                <Feedback
                  error
                  inline
                  message={t("Journal EAC illisible ou format non pris en charge.")}
                />
              </Show>
              <For each={entry.log.sessions}>
                {(session, index) => (
                  <section>
                    <p class="muted">{session.version}</p>
                    <dl class="eac-evidence">
                      <div>
                        <dt>{t("Extraction déclarée")}</dt>
                        <dd>
                          {eacStatus(session.extraction)}
                          {!session.complete ? ` · ${t("Journal incomplet")}` : ""}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("Bases de vérification")}</dt>
                        <dd>
                          {session.databases.length
                            ? t("Déclarations dans le journal")
                            : t("Aucun résultat déclaré")}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("Somme de contrôle du journal")}</dt>
                        <dd>
                          {session.checksum_value ? t("Présente, non validée") : t("Absente")}
                        </dd>
                      </div>
                      <div>
                        <dt>{t("Fichiers actuels")}</dt>
                        <dd>
                          {entry.checks.length
                            ? props.report.current
                              ? t("Vérification effectuée")
                              : t("Résultats périmés")
                            : t("Non vérifiés")}
                        </dd>
                      </div>
                    </dl>
                    <Show when={entry.coverage?.find((c) => c.session === index())}>
                      {(coverage) => (
                        <p class="muted">
                          {t("Couverture du CD original")} · {coverage().compared} /{" "}
                          {coverage().tracks} ·{" "}
                          {t(
                            {
                              matched: "CRC actuels concordants sur toutes les pistes",
                              different: "Différence détectée",
                              partial: "Vérification partielle du disque",
                              unsupported: "Table exacte du CD indisponible ou non comparable",
                              unchecked: "Fichiers pas encore vérifiés",
                            }[coverage().status],
                          )}
                          <Show when={coverage().missing.length}>
                            <small>
                              {" "}
                              · {t("Pistes non comparées")} : {coverage().missing.join(", ")}
                            </small>
                          </Show>
                        </p>
                      )}
                    </Show>
                    <div class="eac-table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>{t("Piste")}</th>
                            <th>{t("Test / copie EAC")}</th>
                            <th>{t("CRC audio actuel")}</th>
                            <th>{t("MD5 audio FLAC")}</th>
                            <th>{t("Empreintes du fichier")}</th>
                          </tr>
                        </thead>
                        <tbody>
                          <For each={session.tracks}>
                            {(track) => {
                              const check = () =>
                                entry.checks.find(
                                  (c) => c.session === index() && c.track === track.number,
                                );
                              return (
                                <tr>
                                  <td>{track.number === 0 ? t("Image") : track.number}</td>
                                  <td>
                                    {eacStatus(track.test_copy)}
                                    <Show when={track.copy_crc}>
                                      <small>CRC EAC {track.copy_crc}</small>
                                    </Show>
                                    <Show when={track.accurate_rip.length}>
                                      <details>
                                        <summary>
                                          {t("Déclarations AccurateRip du journal")}
                                        </summary>
                                        <For each={track.accurate_rip}>
                                          {(line) => <small>{line}</small>}
                                        </For>
                                      </details>
                                    </Show>
                                  </td>
                                  <td>
                                    {eacStatus(check()?.audio_crc ?? "unknown")}
                                    {check()?.actual_crc ? (
                                      <small>{check()?.actual_crc}</small>
                                    ) : null}
                                  </td>
                                  <td>
                                    {check()?.flac_md5 === "Verified"
                                      ? t("MD5 vérifié")
                                      : check()?.flac_md5 === "NoSignature"
                                        ? t("MD5 absent")
                                        : check()?.flac_md5 === "Mismatch"
                                          ? t("MD5 différent")
                                          : "—"}
                                  </td>
                                  <td>
                                    {check()?.file_digest && check()?.baseline === "unknown"
                                      ? t("Référence créée")
                                      : eacStatus(check()?.baseline ?? "unknown")}
                                    <Show when={check()?.file_digest}>
                                      {(digest) => (
                                        <details>
                                          <summary>{t("MD5 et SHA-256")}</summary>
                                          <code>MD5 {digest().md5}</code>
                                          <code>SHA-256 {digest().sha256}</code>
                                          <small>
                                            {t(
                                              "Empreintes des fichiers, étiquettes incluses. Une différence peut provenir d’une modification des métadonnées.",
                                            )}
                                          </small>
                                        </details>
                                      )}
                                    </Show>
                                    <Show when={check()?.reason}>
                                      <small>
                                        {t(
                                          "Comparaison indisponible. Consultez le journal et les formats des fichiers.",
                                        )}
                                      </small>
                                    </Show>
                                  </td>
                                </tr>
                              );
                            }}
                          </For>
                        </tbody>
                      </table>
                    </div>
                    <Show
                      when={
                        session.warnings.length ||
                        session.databases.length ||
                        session.settings.length
                      }
                    >
                      <details>
                        <summary>{t("Détails du journal")}</summary>
                        <For
                          each={[...session.warnings, ...session.databases, ...session.settings]}
                        >
                          {(line) => <p class="eac-log-line">{line}</p>}
                        </For>
                      </details>
                    </Show>
                  </section>
                )}
              </For>
              <Show when={entry.log.text}>
                <details>
                  <summary>{t("Journal original")}</summary>
                  <pre>{entry.log.text}</pre>
                </details>
              </Show>
            </section>
          )}
        </For>
        <p class="muted">
          {t(
            "MD5 et SHA-256 conservent une référence pour les contrôles suivants. Ils ne certifient pas le CD original. Aucun fichier audio n’est modifié.",
          )}
        </p>
      </details>
    </Show>
  );
}

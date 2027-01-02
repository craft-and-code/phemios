import { SettingsListenBrainz } from "./SettingsListenBrainz";
import { SettingsAcoustidContribution } from "./SettingsAcoustidContribution";
import { DiscogsTokenField } from "../components/DiscogsTokenField";
import { EnrichmentOptionsView } from "../components/EnrichmentOptionsView";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { TaskRecoveryButton, type TaskRecovery } from "../components/TaskRecoveryButton";
import { SettingsSourceReview } from "./SettingsSourceReview";
import { errorMessage, isAedeConnectionError } from "../library/aede-availability";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { completeServiceKeySave } from "../library/service-key-save";
import { interfaceProfileIdentity } from "../library/account-preferences";
import { createServiceCancellation } from "../library/service-cancellation";
import { SettingsJamBase } from "./SettingsJamBase";
import { Feedback } from "../components/Feedback";
import { createToolPreferences } from "../library/tool-preferences";
import { t } from "../i18n";
import { createMemo, createSignal, onCleanup, For, Show } from "solid-js";
import { localStatus, saveLocalKeys, saveDiscogsToken } from "../platform/desktop";
import { useLibrary } from "../library/context";
import { sourceLabel } from "../library/sources";
import {
  completeEnrichmentLaunch,
  enrichmentOptions,
  hasActiveEnrichment,
  visibleEnrichmentJobs,
  type EnrichmentOptions,
} from "../library/enrichment";
import { ActionButton } from "../components/ActionButton";
import { Icon } from "../components/Icon";
import { ApiKeyField } from "../components/ApiKeyField";
/** One private native key store serves explicit jobs on either library; no automatic enrichment. */
export function SettingsServices() {
  const prefs = createToolPreferences();
  const summaries = () => prefs.value().summaries,
    discography = () => prefs.value().discography,
    credits = () => prefs.value().credits,
    covers = () => prefs.value().covers,
    fanartPass = () => prefs.value().fanart,
    lyrics = () => prefs.value().lyrics,
    discogs = () => prefs.value().discogs,
    excluded = () => prefs.value().excluded;
  const setFanartPass = (fanart: boolean) => prefs.update({ fanart });
  const setExcluded = (update: (held: ("local" | "server")[]) => ("local" | "server")[]) =>
    prefs.update({ excluded: update(excluded()) });
  const library = useLibrary(),
    [fanart, setFanart] = createSignal(""),
    [acoustidUser, setAcoustidUser] = createSignal(""),
    [discogsKey, setDiscogsKey] = createSignal(""),
    [message, setMessage] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [failure, setFailure] = createSignal(false),
    [retrying, setRetrying] = createSignal<TaskRecovery>();
  const cancellation = createServiceCancellation({
    session: (source) => (source === "local" ? library.localSession() : library.serverSession()),
    cancel: library.tasks.cancel,
  });
  const launching = library.tasks.enrichmentPending;
  const enrichmentActive = () => hasActiveEnrichment(library.tasks.jobs());
  const recentJobs = createMemo(() => visibleEnrichmentJobs(library.tasks.jobs()));
  const device = {};
  const statusRead = createDiagnosticRead(() => (library.demo ? false : device), localStatus);
  const status = statusRead.current;
  const targets = createMemo(() =>
    (["local", "server"] as const).filter((source) => {
      const session = source === "local" ? library.localSession() : library.serverSession();
      return session?.account.role === "admin";
    }),
  );
  const selectedTargets = () => targets().filter((source) => !excluded().includes(source));
  const cannotLaunch = () =>
    busy() || launching() || enrichmentActive() || !selectedTargets().length;
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  async function launch(options: EnrichmentOptions) {
    if (cannotLaunch()) return;
    setMessage("");
    setFailure(false);
    const profile = interfaceProfileIdentity(),
      local = library.localSession(),
      server = library.serverSession(),
      sources = selectedTargets();
    await completeEnrichmentLaunch({
      current: () =>
        alive &&
        profile === interfaceProfileIdentity() &&
        local === library.localSession() &&
        server === library.serverSession(),
      launch: () => library.tasks.enrich(sources, options),
      confirm: (results) => {
        setFailure(results.some((result) => "error" in result));
        setMessage(
          results
            .map((result) =>
              "error" in result
                ? `${sourceLabel(result.source)} · ${result.error}`
                : t("Tâche #{0} lancée sur {1}.", result.task, sourceLabel(result.source)),
            )
            .join("\n"),
        );
      },
      failure: (error) => {
        setFailure(true);
        setMessage(String(error));
      },
    });
  }
  async function save(key: "fanart" | "acoustid-user" | "discogs", remove = false) {
    if (busy()) return;
    const held = interfaceProfileIdentity(),
      current = () => alive && interfaceProfileIdentity() === held,
      fanartKey = fanart(),
      acoustidUserKey = acoustidUser(),
      discogsToken = discogsKey(),
      activateFanart = key === "fanart" && !remove && !!fanartKey.trim();
    setBusy(true);
    setMessage("");
    setFailure(false);
    try {
      await completeServiceKeySave({
        current,
        save: () =>
          key === "discogs"
            ? saveDiscogsToken(remove ? "" : discogsToken, remove)
            : saveLocalKeys(
                key === "fanart" && !remove ? fanartKey : "",
                key === "fanart" && remove,
                key === "acoustid-user" ? { value: remove ? "" : acoustidUserKey, remove } : null,
              ),
        refresh: async () => {
          await statusRead.refetchAfterWrite();
          if (statusRead.error()) throw new Error(statusRead.error());
        },
        commit: () => {
          if (key === "fanart" && fanart() === fanartKey) setFanart("");
          if (key === "acoustid-user" && acoustidUser() === acoustidUserKey) setAcoustidUser("");
          if (key === "discogs" && discogsKey() === discogsToken) setDiscogsKey("");
          if (activateFanart) setFanartPass(true);
          if (key === "fanart" && remove) setFanartPass(false);
          setMessage(
            key === "discogs"
              ? t(
                  remove
                    ? "Jeton Discogs supprimé."
                    : "Jeton Discogs enregistré. Vous pouvez relancer la recherche de logos.",
                )
              : t("Clés communes enregistrées. Elles s’appliquent aux prochains enrichissements."),
          );
        },
      });
    } catch (error) {
      if (current()) {
        setFailure(true);
        setMessage(String(error));
      }
    } finally {
      if (alive) setBusy(false);
    }
  }
  return (
    <div class="settings-card settings-services">
      <h2>{t("Sources externes")}</h2>
      <SettingsListenBrainz />
      <p>
        {t(
          "Une seule configuration pour vos bibliothèques. Les clés restent dans les données privées de Phémios et sont transmises uniquement lorsque vous lancez un enrichissement. La configuration propre du serveur est conservée.",
        )}
      </p>
      <ApiKeyField
        label="Fanart.tv"
        value={fanart()}
        configured={status()?.keys.fanart === true}
        disabled={library.demo || !status()}
        busy={busy()}
        removable={status()?.keys.fanart === true}
        onInput={setFanart}
        onSave={(remove) => void save("fanart", remove)}
      />
      <ApiKeyField
        label={t("Clé utilisateur AcoustID")}
        value={acoustidUser()}
        configured={status()?.keys.acoustid_user === true}
        disabled={library.demo || !status()}
        busy={busy()}
        removable={status()?.keys.acoustid_user === true}
        onInput={setAcoustidUser}
        onSave={(remove) => void save("acoustid-user", remove)}
      />
      <p class="muted">
        {t(
          "AcoustID exige cette clé pour les recherches à partir du 1er janvier 2027. Le moteur Aède embarqué fournit la clé d’application.",
        )}{" "}
        <a href="https://acoustid.org/api-key" target="_blank" rel="noreferrer">
          {t("Obtenir ma clé utilisateur AcoustID")}
        </a>
      </p>
      <DiscogsTokenField
        value={discogsKey()}
        configured={status()?.keys.discogs === true}
        supported={status() ? typeof status()?.keys.discogs === "boolean" : undefined}
        disabled={library.demo || !status()}
        busy={busy()}
        removable={status()?.keys.discogs === true}
        onInput={setDiscogsKey}
        onSave={(remove) => void save("discogs", remove)}
      />
      <Feedback error persistent message={statusRead.error()} />
      <p class="muted">
        {t(
          "MusicBrainz, Cover Art Archive, Wikipédia et Wikidata ne demandent pas de clé API pour les passes utilisées par Aède.",
        )}
      </p>
      <p class="muted">
        {t(
          "Discogs fournit les biographies des labels sans article Wikipédia, à partir de leur lien MusicBrainz. Le jeton ci-dessus permet de récupérer leurs logos.",
        )}
      </p>
      <p class="muted">
        This application uses Discogs’ API but is not affiliated with, sponsored or endorsed by
        Discogs. ‘Discogs’ is a trademark of Zink Media, LLC.
      </p>
      <SettingsJamBase />
      <SettingsJamBase provider="Ticketmaster" />
      <SettingsSourceReview />
      <h3>{t("Enrichir la bibliothèque")}</h3>
      <small>{t("Les options sont enregistrées automatiquement.")}</small>
      <Show when={prefs.error()}>
        <Feedback error message={prefs.error()} />
      </Show>
      <Show when={library.origins().length > 1}>
        <div class="service-targets" aria-label={t("Bibliothèques à enrichir")}>
          <For each={targets()}>
            {(source) => (
              <CheckboxRow
                checked={!excluded().includes(source)}
                onChange={(event) =>
                  setExcluded((held) =>
                    event.currentTarget.checked
                      ? held.filter((s) => s !== source)
                      : [...held, source],
                  )
                }
                labelProps={{ class: "check" }}
              >
                {sourceLabel(source)}
              </CheckboxRow>
            )}
          </For>
        </div>
      </Show>
      <EnrichmentOptionsView
        values={prefs.value()}
        onChange={(key, checked) => prefs.update({ [key]: checked })}
      />
      <Show when={enrichmentActive()}>
        <p class="notice">
          {t("Les tâches d’enrichissement continuent en arrière-plan pendant la lecture.")}
        </p>
      </Show>
      <div class="enrichment-actions">
        <ActionButton
          icon="sparkles"
          busy={launching() || enrichmentActive()}
          disabled={
            cannotLaunch() ||
            ![
              summaries(),
              discography(),
              credits(),
              prefs.value().portraits,
              prefs.value().identify,
              covers(),
              fanartPass(),
              lyrics(),
              discogs(),
            ].some(Boolean)
          }
          onClick={() => void launch(enrichmentOptions(prefs.value()))}
        >
          {t("Lancer l’enrichissement")}
        </ActionButton>
        <ActionButton
          icon="stop"
          busy={cancellation.pending()}
          disabled={!enrichmentActive() || cancellation.pending()}
          onClick={() => void cancellation.stopEnrichment(library.tasks.jobs())}
        >
          {t("Arrêter les tâches en cours")}
        </ActionButton>
      </div>
      <p class="muted">
        {t(
          "MusicBrainz identifie d’abord les éléments de la bibliothèque, puis les services sélectionnés complètent leurs données. Les logos des artistes et des labels, les bannières et les arrière-plans nécessitent l’option Fanart.tv et une clé API configurée. Validez les correspondances incertaines dans la section MusicBrainz ci-dessus.",
        )}
      </p>
      <p class="muted">
        {t(
          "Une biographie nécessite une identité validée et un lien Wikidata fourni par MusicBrainz. Sans identifiant dans les fichiers, validez les correspondances proposées ci-dessus. Trouver un nom dans l’Encyclopédie ne suffit pas ; Picard est une possibilité, pas une obligation.",
        )}
      </p>
      <h3>Chromaprint</h3>
      <p class="muted">
        {t(
          "Aède utilise fpcalc pour calculer les empreintes manquantes sur la machine qui héberge chaque bibliothèque. Ce calcul n’envoie rien à AcoustID.",
        )}
      </p>
      <ActionButton
        icon="sparkles"
        disabled={cannotLaunch()}
        onClick={() => void launch({ fingerprint: true })}
      >
        {t("Calculer les empreintes Chromaprint")}
      </ActionButton>
      <SettingsAcoustidContribution />
      <Show
        when={
          !targets().length ||
          [library.localSession(), library.serverSession()].some(
            (session) => session && session.account.role !== "admin",
          )
        }
      >
        <p class="notice">{t("Connectez un compte administrateur Aède pour lancer une tâche.")}</p>
      </Show>
      <Feedback error message={library.tasks.error()} />
      <Feedback error message={cancellation.error()} onClose={cancellation.clear} />
      <Show when={recentJobs().length}>
        <div class="enrichment-jobs">
          <For each={recentJobs()}>
            {(job) => (
              <section class="enrichment-job">
                <div class="page-heading">
                  <strong>
                    {t("Tâche #{0}", job.task_id)} · {sourceLabel(job.source ?? "server")}
                    <Show when={job.kind === "fingerprint"}>{" · "}Chromaprint</Show>
                    <Show when={job.progress?.phase === "credits" && job.progress.total > 0}>
                      {" · "}
                      {t("{0} / {1} recherches traitées", job.progress!.done, job.progress!.total)}
                    </Show>
                  </strong>
                  <Show when={job.tracking_error}>
                    <TaskRecoveryButton
                      identity={
                        job.source === "local" ? library.localSession() : library.serverSession()
                      }
                      job={job}
                      active={retrying()}
                      onRefresh={async (_event, signal) => {
                        if (retrying()) return;
                        const source = job.source ?? "server";
                        const held = { source, task: job.task_id };
                        setRetrying(held);
                        const cancel = () => {
                          if (retrying() === held) setRetrying(undefined);
                        };
                        signal.addEventListener("abort", cancel, { once: true });
                        try {
                          await library.tasks.restore(source, signal);
                        } finally {
                          signal.removeEventListener("abort", cancel);
                          if (!signal.aborted) cancel();
                        }
                      }}
                    />
                  </Show>
                  <Show when={!job.tracking_error && ["queued", "running"].includes(job.status)}>
                    <span
                      class="spinner"
                      role="status"
                      aria-label={
                        job.kind === "fingerprint"
                          ? t("Calcul des empreintes en cours…")
                          : t("Enrichissement en cours…")
                      }
                    />
                    <button
                      class="icon-button quiet"
                      title={t("Annuler la tâche")}
                      aria-label={t("Annuler la tâche")}
                      disabled={cancellation.pendingJob(job.task_id, job.source ?? "server")}
                      onClick={() => void cancellation.cancel(job.task_id, job.source ?? "server")}
                    >
                      <Icon name="close" />
                    </button>
                  </Show>
                </div>
                <Show
                  when={job.progress && job.progress.total > 0}
                  fallback={
                    <Show when={!job.tracking_error && ["queued", "running"].includes(job.status)}>
                      <progress
                        aria-label={
                          job.kind === "fingerprint"
                            ? t("Progression du calcul des empreintes")
                            : t("Progression de l’enrichissement")
                        }
                      />
                    </Show>
                  }
                >
                  <progress
                    value={job.progress!.done}
                    max={job.progress!.total}
                    aria-label={
                      job.kind === "fingerprint"
                        ? t("Progression du calcul des empreintes")
                        : t("Progression de l’enrichissement")
                    }
                  />
                  <Show when={job.progress!.phase === "enrichment"}>
                    <small>
                      {t("{0} / {1} étapes traitées", job.progress!.done, job.progress!.total)}
                    </small>
                  </Show>
                  <Show when={job.progress!.phase === "portraits"}>
                    <small>
                      {t(
                        "{0} / {1} portraits de contributeurs traités",
                        job.progress!.done,
                        job.progress!.total,
                      )}
                    </small>
                  </Show>
                  <Show when={job.progress!.phase === "fingerprint"}>
                    <small>
                      {t("{0} / {1} fichiers traités", job.progress!.done, job.progress!.total)}
                      <Show when={job.progress!.failed > 0}>
                        {" · "}
                        {t("{0} en échec", job.progress!.failed)}
                      </Show>
                    </small>
                  </Show>
                </Show>
                <p>
                  {(job.tracking_error
                    ? isAedeConnectionError(job.tracking_error)
                      ? t("Suivi de tâche interrompu.")
                      : errorMessage(job.tracking_error)
                    : undefined) ??
                    {
                      queued: t("En attente"),
                      running:
                        job.kind === "fingerprint"
                          ? t("Calcul des empreintes en cours…")
                          : t("Enrichissement en cours…"),
                      completed:
                        job.kind === "fingerprint"
                          ? job.progress?.total === 0
                            ? t("Aucune empreinte à calculer.")
                            : t("Calcul des empreintes terminé.")
                          : t("Enrichissement terminé."),
                      failed:
                        job.kind === "fingerprint"
                          ? t(
                              "Calcul des empreintes partiel ou en échec. Les empreintes enregistrées sont conservées.",
                            )
                          : t(
                              "Enrichissement partiel ou en échec ; les données enregistrées sont conservées.",
                            ),
                      cancelled: t("Tâche annulée ; les données enregistrées sont conservées."),
                    }[job.status]}
                </p>
                <Show when={job.result || job.error}>
                  <details>
                    <summary>{t("Résultats et diagnostics")}</summary>
                    <pre>
                      {[job.result?.stdout, job.result?.stderr, job.error?.message]
                        .filter(Boolean)
                        .join("\n")}
                    </pre>
                  </details>
                </Show>
              </section>
            )}
          </For>
        </div>
      </Show>
      <Feedback error={failure()} message={message()} />
    </div>
  );
}

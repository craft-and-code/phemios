import { Feedback } from "./Feedback";
import { Show } from "solid-js";
import { t } from "../i18n";
import type { Job } from "../library/jobs";
import type { MoodPage } from "../library/moods";
import { ActionButton } from "./ActionButton";
import { RefreshButton } from "./RefreshButton";
/** Shared descriptors are explicit background work; private labels remain owned by the current account. */
export function MoodFeatures(props: {
  identity?: unknown;
  coverage: MoodPage["acoustic"];
  job?: Job;
  admin: boolean;
  submitting: boolean;
  onStart: () => unknown;
  onStop: () => void;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  const active = () => !!props.job && ["queued", "running"].includes(props.job.status);
  return (
    <section class="settings-card mood-features">
      <div class="page-heading">
        <h2>{t("Caractéristiques audio")}</h2>
        <Show when={props.admin}>
          <Show
            when={active()}
            fallback={
              <ActionButton
                icon="moods"
                busy={props.submitting}
                disabled={!props.coverage?.missing}
                onClick={() => void props.onStart()}
              >
                {t("Analyser en arrière-plan")}
              </ActionButton>
            }
          >
            <RefreshButton
              identity={props.identity}
              busy={true}
              label={t("Arrêter l’extraction audio")}
              onRefresh={() => {}}
              onCancel={props.onStop}
            />
          </Show>
        </Show>
      </div>
      <p class="muted">
        {t(
          "{0} analysés · {1} à analyser",
          props.coverage?.ready ?? 0,
          props.coverage?.missing ?? 0,
        )}
      </p>
      <Show when={active() && !props.job?.tracking_error}>
        <p role="status">
          {props.job?.progress?.phase === "waiting_for_playback"
            ? t("En attente de la fin de lecture")
            : t("Extraction audio en cours")}{" "}
          · {props.job?.progress?.done ?? 0} / {props.job?.progress?.total ?? 0}
        </p>
      </Show>
      <Show when={props.job?.tracking_error}>
        {(message) => (
          <>
            <Feedback error inline persistent connectionNotice message={message()} />
            <Show when={props.admin && props.onRetry}>
              <ActionButton icon="refresh" busy={props.retrying ?? false} onClick={props.onRetry}>
                {t("Actualiser le suivi")}
              </ActionButton>
            </Show>
          </>
        )}
      </Show>
      <Show when={props.job?.progress}>
        <p class="muted">
          {t(
            "{0} calculés · {1} réutilisés · {2} indisponibles",
            props.job?.progress?.analyzed,
            props.job?.progress?.reused,
            props.job?.progress?.failed,
          )}
        </p>
      </Show>
      <Show when={props.coverage?.cache_errors}>
        <Feedback
          error
          inline
          message={t(
            "{0} caches illisibles ; les données existantes sont conservées.",
            props.coverage?.cache_errors,
          )}
        />
      </Show>
      <p class="muted">
        {t(
          "Les étiquettes personnelles priment. Avec au moins deux exemples étiquetés sur des pistes ou albums, Aède recherche des sons proches. Sans exemples suffisants, les genres restent utilisés.",
        )}
      </p>
    </section>
  );
}

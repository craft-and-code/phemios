import { Show } from "solid-js";
import { t } from "../i18n";
import type { Job } from "../library/jobs";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";

/** Only Aède-confirmed counters determine progress; the controls never estimate it. */
export function CreditJobProgress(props: {
  job?: Job | undefined;
  starting?: boolean | undefined;
  blocked?: boolean | undefined;
  error?: string | undefined;
  onStart: () => void;
  onCancel: () => void;
  onRetry?: (() => void) | undefined;
}) {
  const active = () => props.job?.status === "running" || props.job?.status === "queued";
  const count = () => (props.job?.progress?.phase === "credits" ? props.job.progress : undefined);
  const status = () => {
    switch (props.job?.status) {
      case "queued":
        return t("Recherche de crédits en attente…");
      case "running":
        return t("Recherche des crédits…");
      case "completed":
        return t("Recherche des crédits terminée.");
      case "cancelled":
        return t("Recherche annulée. Les résultats enregistrés sont conservés.");
      case "failed":
        return t("La recherche des crédits a été interrompue.");
      default:
        return "";
    }
  };
  return (
    <div class="credit-job">
      <Show
        when={active()}
        fallback={
          <ActionButton
            icon="sparkles"
            busy={props.starting === true}
            disabled={props.starting || props.blocked}
            onClick={props.onStart}
          >
            {t("Récupérer les crédits")}
          </ActionButton>
        }
      >
        <ActionButton icon="stop" disabled={props.starting} onClick={props.onCancel}>
          {t("Annuler la recherche")}
        </ActionButton>
      </Show>
      <Show when={props.job}>
        <div class="credit-job-progress" role="status" aria-live="polite">
          <small>{status()}</small>
          <Show when={count()}>
            {(value) => (
              <Show
                when={value().total > 0}
                fallback={<small>{t("Aucune nouvelle recherche nécessaire.")}</small>}
              >
                <progress
                  value={value().done}
                  max={value().total}
                  aria-label={t("Progression des crédits")}
                />
                <small>{t("{0} / {1} recherches traitées", value().done, value().total)}</small>
                <Show when={value().failed}>
                  <small>
                    {value().failed === 1
                      ? t("1 recherche sans réponse exploitable")
                      : t("{0} recherches sans réponse exploitable", value().failed)}
                  </small>
                </Show>
              </Show>
            )}
          </Show>
        </div>
      </Show>
      <Feedback
        error
        persistent
        message={
          props.error ||
          props.job?.tracking_error ||
          (props.job?.status === "failed" ? props.job.error?.message : "") ||
          ""
        }
      />
      <Show when={props.job?.tracking_error && props.onRetry}>
        <ActionButton icon="refresh" disabled={props.starting} onClick={props.onRetry}>
          {t("Actualiser le suivi")}
        </ActionButton>
      </Show>
    </div>
  );
}

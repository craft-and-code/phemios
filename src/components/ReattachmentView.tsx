import { For, Show, onMount, type JSX } from "solid-js";
import { t, locale } from "../i18n";
import {
  type RecoveryRow,
  type RecoveryCandidate,
  type RecoveryEvent,
  type RecoveryPage,
  type RecoveryPreview,
  type RecoveryForget,
  type RecoveryForgetAll,
  recoveryLabels,
} from "../library/reattachments";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { Pagination } from "./Pagination";
import { SearchField } from "./SearchField";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import "./CatalogueRelations.css";
import "./ReattachmentView.css";
/** Recovery presents engine previews; it never infers a replacement or merges records itself. */
export function ReattachmentView(props: {
  refresh?: JSX.Element;
  onCancelForget?: () => void;
  canForget?: boolean;
  canForgetAll?: boolean;
  forgetAllPreview?: RecoveryForgetAll | undefined;
  onForgetAll?: () => void;
  onConfirmForgetAll?: () => void;
  forgetting?: string | undefined;
  forgetPreview?: RecoveryForget | undefined;
  onForget?: (row: RecoveryRow) => void;
  onConfirmForget?: (row: RecoveryRow) => void;
  waiting?: RecoveryPage<RecoveryRow> | undefined;
  history?: RecoveryPage<RecoveryEvent> | undefined;
  candidates?: RecoveryPage<RecoveryCandidate> | undefined;
  selected?: RecoveryRow | undefined;
  target?: RecoveryCandidate | undefined;
  preview?: RecoveryPreview | undefined;
  query: string;
  busy: boolean;
  loading: boolean;
  writable: boolean;
  error: string;
  message: string;
  onSelect: (row: RecoveryRow) => void;
  onTarget: (row: RecoveryCandidate) => void;
  onQuery: (text: string) => void;
  onSearch: () => void;
  onPage: (view: "waiting" | "history" | "candidates", offset: number) => void;
  onPreview: () => void;
  onApply: () => void;
  onCancel: () => void;
  onUndo: (id: number) => void;
}) {
  const deleteAllUnavailable = () =>
    !props.waiting
      ? t("La liste des données en attente doit être chargée.")
      : !props.writable
        ? t("Ce compte est en lecture seule.")
        : !props.canForgetAll
          ? t("Mettez à jour puis redémarrez Aède pour supprimer toutes les données en attente.")
          : !props.waiting.total
            ? t("Aucune donnée personnelle à réassocier.")
            : undefined;
  const page = <T,>(
    value: RecoveryPage<T> | undefined,
    view: "waiting" | "history" | "candidates",
  ) => (
    <Show when={value && value.total > 50}>
      <Pagination
        offset={value!.offset}
        size={50}
        total={value!.total}
        count={value!.items.length}
        busy={props.busy || props.loading}
        onOffset={(offset) => props.onPage(view, offset)}
      />
    </Show>
  );
  const editor = () => (
    <Show when={props.selected}>
      {(selected) => (
        <section class="doctor-report-card recovery-selection">
          <h2>{t("Remplacer la référence de {0}", selected().title)}</h2>
          <SearchField
            aria-label={t("Chercher l’élément actuel")}
            placeholder={t("Chercher l’élément actuel")}
            value={props.query}
            disabled={props.busy}
            onInput={(e) => props.onQuery(e.currentTarget.value)}
            onSearchSubmit={(e) => {
              e.preventDefault();
              props.onSearch();
            }}
            ref={(input) => onMount(() => input.focus({ preventScroll: true }))}
            submit={{ busy: props.loading, disabled: props.busy || !props.query.trim() }}
          />
          <ul class="recovery-items">
            <For each={props.candidates?.items ?? []}>
              {(row) => (
                <li>
                  <div>
                    <strong>{row.title}</strong>
                    <small>{row.detail}</small>
                  </div>
                  <button
                    type="button"
                    aria-pressed={props.target?.reference === row.reference}
                    disabled={props.busy}
                    onClick={() => props.onTarget(row)}
                  >
                    {t("Sélectionner")}
                  </button>
                </li>
              )}
            </For>
          </ul>
          <Show when={props.candidates?.total === 0}>
            <p>{t("Aucun résultat")}</p>
          </Show>
          {page(props.candidates, "candidates")}
          <Show when={props.target}>
            <p>{t("Destination : {0}", props.target?.title)}</p>
          </Show>
          <Show when={!props.preview}>
            <div class="settings-actions">
              <button
                type="button"
                disabled={props.busy || !props.target}
                onClick={props.onPreview}
              >
                {t("Prévisualiser la réassociation")}
              </button>
              <button type="button" disabled={props.busy} onClick={props.onCancel}>
                {t("Annuler")}
              </button>
            </div>
          </Show>
        </section>
      )}
    </Show>
  );
  const previewPanel = () => (
    <Show when={props.preview}>
      {(preview) => (
        <section
          class="doctor-report-card recovery-preview"
          aria-label={t("Aperçu de la réassociation")}
        >
          <h2>
            {t(
              preview().undo ? "Annuler cette réassociation" : "Vérifier les données à réassocier",
            )}
          </h2>
          <p>
            {preview().from} → {preview().to}
          </p>
          <dl>
            <For each={Object.entries(preview().summary).filter(([, count]) => count > 0)}>
              {([key, count]) => (
                <div>
                  <dt>{t(recoveryLabels[key as keyof typeof recoveryLabels])}</dt>
                  <dd>{count}</dd>
                </div>
              )}
            </For>
          </dl>
          <p>
            {t(
              "Une destination contenant déjà des données incompatibles est refusée. L’annulation restera possible tant que les données déplacées n’ont pas changé.",
            )}
          </p>
          <div class="settings-actions">
            <button type="button" class="primary" disabled={props.busy} onClick={props.onApply}>
              {t(preview().undo ? "Confirmer l’annulation" : "Confirmer la réassociation")}
            </button>
            <button type="button" disabled={props.busy} onClick={props.onCancel}>
              {t("Annuler")}
            </button>
          </div>
        </section>
      )}
    </Show>
  );
  return (
    <div class="doctor-report-stack reattachment-view">
      <div class="doctor-report-toolbar reattachment-intro">
        <p class="muted">
          {t("Retrouvez les annotations, écoutes et listes dont l’élément a disparu du catalogue.")}
          <br />
          {t("Choisissez explicitement son remplaçant ; aucun fichier audio n’est déplacé.")}
        </p>
        <div class="reattachment-intro-actions">
          <button
            class="icon-button quiet"
            type="button"
            title={deleteAllUnavailable() ?? t("Tout supprimer")}
            aria-label={t("Supprimer toutes les données en attente")}
            aria-disabled={!!deleteAllUnavailable() || props.busy}
            onClick={() => {
              if (!deleteAllUnavailable() && !props.busy) props.onForgetAll?.();
            }}
          >
            <Icon name="trash" />
          </button>
          {props.refresh}
        </div>
      </div>
      <Show when={props.waiting?.total && !props.canForgetAll && props.writable}>
        <p class="muted">{deleteAllUnavailable()}</p>
      </Show>
      <Show when={props.waiting}>
        {(value) => (
          <>
            <Show
              when={value().items.length}
              fallback={<p>{t("Aucune donnée personnelle à réassocier.")}</p>}
            >
              <ul class="recovery-items">
                <For each={value().items}>
                  {(row) => (
                    <li>
                      <div>
                        <strong>{row.title}</strong>
                        <small>{row.reference}</small>
                      </div>
                      <div class="recovery-row-actions">
                        <Show when={props.canForget && props.writable}>
                          <Show
                            when={props.forgetting === row.reference && props.forgetPreview}
                            fallback={
                              <button
                                type="button"
                                class="icon-button quiet"
                                disabled={props.busy}
                                title={t("Supprimer les données en attente")}
                                aria-label={t("Supprimer les données en attente")}
                                onClick={() => props.onForget?.(row)}
                              >
                                <Icon name="trash" />
                              </button>
                            }
                          >
                            <button
                              type="button"
                              class="icon-button quiet"
                              aria-label={t("Confirmer la suppression de {0}", row.title)}
                              title={t("Confirmer la suppression de {0}", row.title)}
                              disabled={props.busy}
                              onClick={() => props.onConfirmForget?.(row)}
                            >
                              <Icon name="check" />
                            </button>
                            <button
                              type="button"
                              class="icon-button quiet icon-close"
                              aria-label={t("Annuler")}
                              title={t("Annuler")}
                              disabled={props.busy}
                              onClick={props.onCancelForget}
                            >
                              <Icon name="close" />
                            </button>
                          </Show>
                        </Show>
                        <button
                          type="button"
                          aria-expanded={props.selected?.reference === row.reference}
                          disabled={props.busy || !props.writable}
                          onClick={() =>
                            props.selected?.reference === row.reference
                              ? props.onCancel()
                              : props.onSelect(row)
                          }
                        >
                          {t("Choisir un remplaçant")}
                        </button>
                      </div>
                      <Show
                        when={
                          props.forgetPreview?.reference === row.reference && props.forgetPreview
                        }
                      >
                        {(preview) => (
                          <div class="recovery-row-body recovery-delete-summary" role="status">
                            <strong>
                              {t(
                                "Supprimer définitivement les données personnelles de cette ligne ?",
                              )}
                            </strong>
                            <span>
                              {Object.entries(preview().summary)
                                .filter(([, count]) => count > 0)
                                .map(
                                  ([key, count]) =>
                                    `${t(recoveryLabels[key as keyof RecoveryForget["summary"]])} : ${count}`,
                                )
                                .join(" · ")}
                            </span>
                          </div>
                        )}
                      </Show>
                      <Show when={props.selected?.reference === row.reference}>
                        <div class="recovery-row-body doctor-report-stack">
                          {editor()}
                          <Show when={props.preview && !props.preview.undo}>{previewPanel()}</Show>
                        </div>
                      </Show>
                    </li>
                  )}
                </For>
              </ul>
              {page(value(), "waiting")}
            </Show>
          </>
        )}
      </Show>
      <Show when={props.preview?.undo}>{previewPanel()}</Show>
      <Show when={props.history?.total}>
        <details class="catalogue-relation recovery-history">
          <summary>{t("Réassociations précédentes")}</summary>
          <ul class="recovery-items">
            <For each={props.history?.items ?? []}>
              {(row) => (
                <li>
                  <div>
                    <strong>
                      {row.from} → {row.to}
                    </strong>
                    <small>
                      {new Date(row.at * 1000).toLocaleString(locale())} ·{" "}
                      {t(
                        row.undone_at === null
                          ? "Réassociation enregistrée"
                          : "Réassociation annulée",
                      )}
                    </small>
                  </div>
                  <button
                    type="button"
                    disabled={!props.writable || props.busy || !row.can_undo}
                    onClick={() => props.onUndo(row.id)}
                  >
                    {t("Prévisualiser l’annulation")}
                  </button>
                </li>
              )}
            </For>
          </ul>
          {page(props.history, "history")}
        </details>
      </Show>
      <Show when={props.forgetAllPreview}>
        {(preview) => (
          <ConfirmationDialog
            title={t("Supprimer toutes les données en attente")}
            description={t(
              "Cette action supprimera définitivement les données personnelles liées aux {0} références en attente de ce compte. Les fichiers audio et l’historique des réassociations sont conservés.",
              preview().total,
            )}
            confirmLabel={t("Tout supprimer")}
            onConfirm={() => props.onConfirmForgetAll?.()}
            onCancel={props.onCancel}
          >
            <p class="muted">
              {Object.entries(preview().summary)
                .filter(([, count]) => count > 0)
                .map(
                  ([key, count]) =>
                    `${t(recoveryLabels[key as keyof RecoveryForgetAll["summary"]])} : ${count}`,
                )
                .join(" · ")}
            </p>
          </ConfirmationDialog>
        )}
      </Show>
      <Feedback error persistent message={props.error} />
      <Feedback persistent message={props.message} />
    </div>
  );
}

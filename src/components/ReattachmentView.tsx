import { For, Show } from "solid-js";
import { t, locale } from "../i18n";
import {
  type RecoveryRow,
  type RecoveryCandidate,
  type RecoveryEvent,
  type RecoveryPage,
  type RecoveryPreview,
  recoveryLabels,
} from "../library/reattachments";
import { Pagination } from "./Pagination";
import { SearchField } from "./SearchField";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import "./ReattachmentView.css";
/** Recovery presents engine previews; it never infers a replacement or merges records itself. */
export function ReattachmentView(props: {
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
  onHistory: (open: boolean) => void;
}) {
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
  return (
    <div class="reattachment-view">
      <p>
        {t(
          "Retrouvez les annotations, écoutes et listes dont l’élément a disparu du catalogue. Choisissez explicitement son remplaçant ; aucun fichier audio n’est déplacé.",
        )}
      </p>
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
                      <button
                        type="button"
                        disabled={props.busy || !props.writable}
                        onClick={() => props.onSelect(row)}
                      >
                        {t("Choisir un remplaçant")}
                      </button>
                    </li>
                  )}
                </For>
              </ul>
              {page(value(), "waiting")}
            </Show>
          </>
        )}
      </Show>
      <Show when={props.selected}>
        {(selected) => (
          <section class="settings-card recovery-selection">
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
              trailing={
                <button
                  type="submit"
                  class="icon-button"
                  disabled={props.busy || !props.query.trim()}
                  aria-label={t("Rechercher")}
                >
                  <Icon name="search" />
                </button>
              }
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
      <Show when={props.preview}>
        {(preview) => (
          <section
            class="settings-card recovery-preview"
            aria-label={t("Aperçu de la réassociation")}
          >
            <h2>
              {t(
                preview().undo
                  ? "Annuler cette réassociation"
                  : "Vérifier les données à réassocier",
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
      <details onToggle={(e) => props.onHistory(e.currentTarget.open)}>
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
      <Feedback error persistent message={props.error} />
      <Feedback persistent message={props.message} />
    </div>
  );
}

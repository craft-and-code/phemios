import { For, Show } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { ChoiceSelect } from "./ChoiceSelect";
import { Pagination } from "./Pagination";
import type { ForgetFilter, ForgetPreview } from "../library/library-maintenance";
export const forgetLabels: Record<string, string> = {
  source: "Informations sources",
  review: "Décisions de rapprochement",
  credit_exclusion: "Exclusions de crédits",
  analysis: "Analyses importées",
};
export function LibraryForgetView(props: {
  filter: ForgetFilter;
  providers?: string[] | undefined;
  preview?: ForgetPreview | undefined;
  busy: boolean;
  onFilter: (f: ForgetFilter) => void;
  onReview: () => unknown;
  onForget: () => unknown;
  onOffset: (n: number) => void;
}) {
  return (
    <section class="library-tools-card">
      <h3>{t("Oublier des données conservées")}</h3>
      <p class="muted">
        {t(
          "Supprimez uniquement les informations conservées par Aède. Les fichiers audio, les rapports d’origine, vos notes et les références d’intégrité sont conservés. Faites une sauvegarde avant de continuer.",
        )}
      </p>
      <div class="library-tools-actions">
        <ChoiceSelect
          label={t("Données à oublier")}
          value={props.filter.kind}
          disabled={props.busy}
          options={[
            { value: "sources", label: t("Enrichissements et décisions de sources") },
            { value: "analyses", label: t("Analyses importées") },
          ]}
          onChange={(v) => props.onFilter({ kind: v as ForgetFilter["kind"], pending: false })}
        />
        <ChoiceSelect
          label={t("Source concernée")}
          value={props.filter.source ?? ""}
          disabled={props.busy}
          options={[
            { value: "", label: t("Toutes les sources") },
            ...(props.providers ?? props.preview?.providers ?? []).map((value) => ({
              value,
              label: value,
            })),
          ]}
          onChange={(v) => props.onFilter({ ...props.filter, source: v || undefined })}
        />
      </div>
      <Show when={props.filter.kind === "analyses"}>
        <CheckboxRow
          disabled={props.busy}
          checked={props.filter.pending}
          onChange={(e) => props.onFilter({ ...props.filter, pending: e.currentTarget.checked })}
        >
          {t("Uniquement les analyses en attente de fichier")}
        </CheckboxRow>
      </Show>
      <div class="library-tools-actions">
        <ActionButton icon="search" disabled={props.busy} onClick={props.onReview}>
          {t("Examiner les données concernées")}
        </ActionButton>
      </div>
      <Show when={props.preview}>
        {(p) => (
          <>
            <h4>{t("Aperçu avant suppression")}</h4>
            <dl class="library-tools-preview">
              <For each={Object.entries(p().counts)}>
                {([kind, n]) => (
                  <div>
                    <dt>{t(forgetLabels[kind]!)}</dt>
                    <dd>{n}</dd>
                  </div>
                )}
              </For>
            </dl>
            <Show when={p().scan_required}>
              <p class="muted">
                {t(
                  "Les sources sélectionnées incluent leurs corrections manuelles et décisions associées. Un scan sera nécessaire pour actualiser le catalogue. Les informations externes pourront revenir lors d’un enrichissement ultérieur.",
                )}
              </p>
            </Show>
            <ul class="library-forget-items">
              <For each={p().items}>
                {(i) => (
                  <li>
                    <strong>{t(forgetLabels[i.kind]!)}</strong> · {i.source}
                    <code>{i.subject}</code>
                  </li>
                )}
              </For>
            </ul>
            <Show when={p().total > 50 || p().offset > 0}>
              <Pagination
                offset={p().offset}
                size={50}
                total={p().total}
                count={p().items.length}
                busy={props.busy}
                onOffset={props.onOffset}
              />
            </Show>
            <Show when={p().total > 0} fallback={<p>{t("Aucune donnée concernée.")}</p>}>
              <div class="library-tools-actions">
                <ActionButton icon="trash" disabled={props.busy} onClick={props.onForget}>
                  {t("Oublier les données sélectionnées")}
                </ActionButton>
              </div>
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}

import { Feedback } from "./Feedback";
import { PageLoader } from "./PageLoader";
import { t } from "../i18n";
import { createEffect, createSignal, For, Show } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { numberLabel, type Page, type Statistics } from "../library/statistics";
export interface StatRow {
  label: string;
  count: number;
  extra?: string;
  reference?: string | null;
  /** A catalog selection is prepared before the internal link is followed. */
  browse?: { href: string; select: () => void };
}
/** Independent bounded pagination keeps every ranking accessible without rendering all rows. */
export function StatisticsTable(props: {
  title: string;
  unit: string;
  first: Statistics;
  read: (offset: number) => Promise<Statistics>;
  rows: (report: Statistics) => Page<StatRow>;
}) {
  const [offset, setOffset] = createSignal(0);
  const report = createDiagnosticRead(
    () => (offset() ? { offset: offset(), read: props.read, first: props.first } : false),
    (key) => key.read(key.offset),
    { retainWithin: (key) => key.offset, retainOnError: true },
  );
  const visible = () => !offset() || !!report.current();
  const page = () => props.rows(report.current() ?? props.first);
  createEffect(() => {
    const total = page().total;
    if (offset() && offset() >= total) setOffset(Math.floor(Math.max(0, total - 1) / 50) * 50);
  });
  const max = () => Math.max(1, ...page().items.map((row) => row.count));
  return (
    <section class="stat-table">
      <h2>{props.title}</h2>
      <small>{props.unit}</small>
      <Show when={report.loading() && !visible()}>
        <PageLoader inline />
      </Show>
      <Show when={report.error()}>
        <Feedback error persistent message={String(report.error())} />
        <button onClick={() => report.refetch()}>{t("Réessayer")}</button>
      </Show>
      <Show when={visible()}>
        <Show
          when={page().items.length}
          fallback={<p class="muted">{t("Aucune donnée enregistrée.")}</p>}
        >
          <ol>
            <For each={page().items}>
              {(row) => (
                <li>
                  <span class="stat-label">
                    <Show
                      when={row.browse}
                      fallback={
                        <Show when={row.reference} fallback={row.label}>
                          {(ref) => (
                            <a href={`#/artist/${encodeURIComponent(ref())}`}>{row.label}</a>
                          )}
                        </Show>
                      }
                    >
                      {(browse) => (
                        <a href={browse().href} onClick={() => browse().select()}>
                          {row.label}
                        </a>
                      )}
                    </Show>
                    <small>{row.extra}</small>
                  </span>
                  <span class="stat-bar" aria-hidden="true">
                    <span style={{ width: `${(row.count / max()) * 100}%` }} />
                  </span>
                  <strong>{numberLabel(row.count)}</strong>
                </li>
              )}
            </For>
          </ol>
        </Show>
      </Show>
      <Show when={page().total > 50}>
        <div class="stat-pagination">
          <button
            disabled={offset() === 0 || report.loading()}
            onClick={() => setOffset(Math.max(0, offset() - 50))}
          >
            {t("Précédent")}{" "}
          </button>
          <span>
            {offset() + 1}–{Math.min(offset() + 50, page().total)} / {numberLabel(page().total)}
          </span>
          <button
            disabled={offset() + 50 >= page().total || report.loading()}
            onClick={() => setOffset(offset() + 50)}
          >
            {t("Suivant")}{" "}
          </button>
        </div>
      </Show>
    </section>
  );
}

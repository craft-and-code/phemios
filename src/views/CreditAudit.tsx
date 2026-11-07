import { createSignal, For, Show } from "solid-js";
import { CreditEnrichment } from "../components/CreditEnrichment";
import { Feedback } from "../components/Feedback";
import { PageLoader } from "../components/PageLoader";
import { Pagination } from "../components/Pagination";
import { RefreshButton } from "../components/RefreshButton";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { musicEntityLink } from "../library/music-entity";
import { referenceSource } from "../library/sources";
import { requestAede } from "../platform/desktop";

const labels = {
  credited: "Avec crédits",
  waiting: "Recherche à faire",
  unidentified: "Identifiant manquant",
  empty: "Recherche sans résultat",
  untrusted: "Source à vérifier",
} as const;
const statuses = Object.keys(labels) as (keyof typeof labels)[];
type Counts = Record<keyof typeof labels | "total", number>;
type Audit = {
  recordings: Counts;
  editions: Counts;
  total: number;
  items: {
    reference: string;
    title: string;
    artist: string | null;
    recordings: Counts;
    edition_status: keyof typeof labels;
  }[];
};

export function CreditAudit() {
  const library = useLibrary();
  const [status, filter] = createSignal(""),
    [offset, setOffset] = createSignal(0);
  const [active, setActive] = createSignal("");
  const read = createDiagnosticRead(
    () => {
      const owner = library.session(),
        source = library.source();
      return owner && library.parental.available(source)
        ? {
            owner,
            source,
            status: status(),
            offset: offset(),
            policy: library.parental.viewScope(),
          }
        : false;
    },
    async ({ owner, source, status, offset }, admission) => {
      const info = await requestAede<{ capabilities?: string[] }>(
        "/api/v1/status",
        {},
        "GET",
        null,
        source,
        owner,
      );
      if (!admission.current()) return undefined;
      if (!info.capabilities?.includes("credit_audit_v1"))
        throw new Error(t("Mettez à jour puis redémarrez Aède pour afficher l’audit des crédits."));
      const result = await requestAede<Audit>(
        "/api/v1/credit-audit",
        {
          offset: String(offset),
          limit: "50",
          ...(status ? { status } : {}),
        },
        "GET",
        null,
        source,
        owner,
      );
      const count = (value: number) => Number.isSafeInteger(value) && value >= 0;
      const counts = (values: Counts) =>
        values &&
        [values.total, ...statuses.map((key) => values[key])].every(count) &&
        statuses.reduce((sum, key) => sum + values[key], 0) === values.total;
      if (
        !result ||
        !counts(result.recordings) ||
        !counts(result.editions) ||
        !count(result.total) ||
        !Array.isArray(result.items) ||
        result.items.length !== Math.min(50, Math.max(0, result.total - offset)) ||
        result.items.some(
          (row) =>
            !row ||
            typeof row.reference !== "string" ||
            !row.reference.startsWith("release:") ||
            referenceSource(row.reference) !== source ||
            typeof row.title !== "string" ||
            !(row.artist === null || typeof row.artist === "string") ||
            !statuses.includes(row.edition_status) ||
            !counts(row.recordings),
        )
      ) {
        throw new Error(t("Réponse Aède invalide."));
      }
      return result;
    },
  );
  function move(value: number) {
    setOffset(value);
    setActive("");
  }
  return (
    <>
      <div class="doctor-toolbar">
        <div class="choices" aria-label={t("Filtrer la couverture des crédits")}>
          <For each={["", ...statuses] as const}>
            {(key) => (
              <button
                type="button"
                aria-pressed={status() === key}
                onClick={() => {
                  filter(key);
                  move(0);
                }}
              >
                {t(key ? labels[key] : "Tous")}
              </button>
            )}
          </For>
        </div>
        <RefreshButton
          identity={library.session()}
          busy={read.loading()}
          onCancel={read.cancel}
          onRefresh={read.refetch}
        />
      </div>
      <Show when={read.loading()}>
        <PageLoader result />
      </Show>
      <Feedback error persistent message={read.error()} />
      <Show when={read.current()}>
        {(audit) => (
          <>
            <div class="credit-audit-summary">
              <For
                each={
                  [
                    ["Enregistrements", audit().recordings],
                    ["Éditions", audit().editions],
                  ] as const
                }
              >
                {([name, counts]) => (
                  <div class="credit-audit-tile">
                    <strong>
                      {t(name)} · {counts.total}
                    </strong>
                    <For each={statuses}>
                      {(key) => (
                        <span>
                          {t(labels[key])} · {counts[key]}
                        </span>
                      )}
                    </For>
                  </div>
                )}
              </For>
            </div>
            <Show
              when={audit().items.length}
              fallback={<p>{t("Aucun album dans cette sélection.")}</p>}
            >
              <ul class="doctor-issues credit-audit-results">
                <For each={audit().items}>
                  {(row) => (
                    <li>
                      <div class="credit-audit-row">
                        <div>
                          <h2>
                            <a href={musicEntityLink(row.reference)}>{row.title}</a>
                          </h2>
                          <Show when={row.artist}>
                            <p>{row.artist}</p>
                          </Show>
                        </div>
                        <div>
                          <p>
                            {t("Édition")} · {t(labels[row.edition_status])}
                          </p>
                          <p>
                            {t("Enregistrements")} ·{" "}
                            {statuses
                              .filter((key) => row.recordings[key] > 0)
                              .map((key) => `${t(labels[key])} ${row.recordings[key]}`)
                              .join(" · ")}
                          </p>
                        </div>
                      </div>
                      <Show
                        when={
                          library.session()?.account.role === "admin" &&
                          (row.edition_status === "waiting" || row.recordings.waiting > 0)
                        }
                      >
                        <button
                          type="button"
                          aria-expanded={active() === row.reference}
                          onClick={() => setActive(active() === row.reference ? "" : row.reference)}
                        >
                          {t("Gérer les crédits")}
                        </button>
                        <Show when={active() === row.reference}>
                          <CreditEnrichment
                            reference={row.reference}
                            onSettled={() => {
                              move(0);
                              void read.refetch();
                            }}
                          />
                        </Show>
                      </Show>
                    </li>
                  )}
                </For>
              </ul>
            </Show>
            <Show when={audit().total > 50 || offset() > 0}>
              <Pagination
                offset={offset()}
                size={50}
                total={audit().total}
                count={audit().items.length}
                busy={read.pending()}
                onOffset={move}
              />
            </Show>
          </>
        )}
      </Show>
    </>
  );
}

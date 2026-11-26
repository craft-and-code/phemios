import { For, Show, createSignal, createEffect, createUniqueId, on, type JSX } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { IconButton } from "../../packages/ui/IconButton";
import { SearchInput } from "../../packages/ui/SearchInput";
import { Icon } from "../components/Icon";
import { Pagination } from "../components/Pagination";
import { Feedback } from "../components/Feedback";
import { RefreshButton } from "../components/RefreshButton";
import { ResultCount } from "../components/ResultCount";
import { StickyHeader } from "../components/StickyHeader";
import { PageLoader } from "../components/PageLoader";
import { t, locale } from "../i18n";
import { formats, statuses, moneyText, type PhysicalRecord } from "./model";
import { PhysicalCover, PhysicalImage } from "./PhysicalCover";
import { PhysicalScanner } from "./PhysicalScanner";
import { createPhysicalScanner } from "./scanner";
import { PhysicalEditor } from "./PhysicalEditor";
import { PhysicalSelect } from "./PhysicalFields";
import type { PhysicalCollectionModel } from "./controller";
import type { QueueSearchItem } from "../library/queue-search";
import "./physical.css";
/** Props-only inventory surface; the captured-account adapter is supplied by the real page. */
export function PhysicalCollectionView(props: {
  model: PhysicalCollectionModel;
  cover?: (row: PhysicalRecord) => string | undefined;
  actions?: (row: PhysicalRecord) => JSX.Element;
  search: (q: string) => Promise<QueueSearchItem[]>;
  onPlay: (ref: string) => void | Promise<void>;
}) {
  const m = props.model,
    scans = createPhysicalScanner(m),
    [query, setQuery] = createSignal(""),
    [format, setFormat] = createSignal(""),
    [status, setStatus] = createSignal(""),
    [scanner, setScanner] = createSignal(false),
    [management, setManagement] = createSignal(false),
    [loansOpen, setLoansOpen] = createSignal(false);
  const searchId = createUniqueId();
  let pageRoot: HTMLElement | undefined, searchInput: HTMLInputElement | undefined;
  createEffect(
    on(
      () => m.selected()?.id,
      (id, previous) => {
        if (id !== previous) setLoansOpen(false);
        if (id) {
          setManagement(true);
          queueMicrotask(() => pageRoot?.scrollIntoView({ block: "start" }));
        }
      },
    ),
  );
  const filters = () => ({ q: query(), format: format(), status: status(), offset: "0" });
  return (
    <section
      class="page result-page physical-page"
      aria-label={t("Collection physique")}
      ref={(element) => {
        pageRoot = element;
      }}
    >
      <StickyHeader>
        <div class="page-heading physical-heading">
          <Button
            icon={<Icon name="plus" />}
            disabled={!m.canWrite || m.busy() || (management() && m.draftDirty())}
            onClick={() => {
              if (!m.draftDirty()) m.add();
              setScanner(false);
              setManagement(true);
            }}
          >
            {t("Ajouter un objet")}
          </Button>
          <Button
            icon={<Icon name="recognition" />}
            aria-pressed={management() && scanner()}
            disabled={!m.canWrite}
            onClick={() => {
              setScanner(true);
              setManagement(true);
            }}
          >
            {t("Scanner des objets")}
          </Button>
          <Button
            icon={<Icon name="list" />}
            aria-pressed={!management()}
            tone={!management() ? "primary" : "secondary"}
            disabled={m.writing()}
            onClick={() => setManagement(false)}
          >
            {t("Liste")}
          </Button>
          <div class="physical-heading-end">
            <Show when={!management() && m.page()}>
              {(page) => <ResultCount value={page().total} />}
            </Show>
            <RefreshButton
              disabled={m.writing()}
              busy={m.busy()}
              onRefresh={() => m.load()}
              onCancel={m.cancelRead}
            />
          </div>
        </div>
      </StickyHeader>
      <Feedback error persistent message={m.error()} onClose={m.clearError} />
      <div class="physical-management" hidden={!management()}>
        <Show when={scanner()}>
          <PhysicalScanner model={m} scanner={scans} />
        </Show>
        <Show when={m.selected()} keyed>
          {(row) => (
            <PhysicalEditor
              row={row}
              loansOpen={loansOpen()}
              onLoansOpen={setLoansOpen}
              onClose={() => {
                if (m.busy()) return;
                m.close();
                setScanner(false);
                setManagement(false);
              }}
              onSaved={scans.saved}
              scanNext={scanner()}
              model={m}
              search={props.search}
              onPlay={props.onPlay}
              cover={props.cover}
            />
          )}
        </Show>
        <Show when={!m.selected() && !scanner()}>
          <p class="physical-help">
            {t(
              "Ouvrez un objet depuis la liste, ajoutez un exemplaire ou scannez son code-barres.",
            )}
          </p>
        </Show>
      </div>
      <Show when={!management()}>
        <Show when={m.page()}>
          {(page) => (
            <>
              <div class="physical-statistics">
                <span>
                  <strong>{page().statistics.roots}</strong> {t("objets de collection")}
                </span>
                <span>
                  <strong>{page().statistics.copies}</strong> {t("objets et composants")}
                </span>
                <span>
                  <strong>{page().statistics.loaned}</strong> {t("prêtés")}
                </span>
                <span>
                  <strong>{page().statistics.incomplete}</strong> {t("incomplets")}
                </span>
                <For each={Object.entries(page().statistics.values)}>
                  {([currency, minor]) => (
                    <span>
                      {t("Estimation personnelle")} :{" "}
                      <strong>{moneyText({ currency, minor }, locale())}</strong> ·{" "}
                      {page().statistics.valued} {t("objets estimés")}
                    </span>
                  )}
                </For>
              </div>
              <search>
                <form
                  class="physical-filters"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void m.load(filters());
                  }}
                >
                  <div class="physical-field">
                    <label for={searchId}>{t("Rechercher dans ma collection")}</label>
                    <div class="physical-search-input">
                      <SearchInput
                        id={searchId}
                        ref={(element) => {
                          searchInput = element;
                        }}
                        name="q"
                        maxlength={1024}
                        value={query()}
                        onInput={(event) => setQuery(event.currentTarget.value)}
                      />
                      <Show when={query()}>
                        <IconButton
                          size="compact"
                          label={t("Effacer la recherche")}
                          icon={<Icon name="close" />}
                          onClick={() => {
                            setQuery("");
                            searchInput?.focus();
                            void m.load({ q: "", offset: "0" });
                          }}
                        />
                      </Show>
                    </div>
                  </div>
                  <PhysicalSelect
                    name="format-filter"
                    label="Format"
                    value={format()}
                    onChange={setFormat}
                    options={[
                      { value: "", label: "Tous les formats" },
                      ...Object.entries(formats).map(([value, label]) => ({ value, label })),
                    ]}
                  />
                  <PhysicalSelect
                    name="status-filter"
                    label="Statut"
                    value={status()}
                    onChange={setStatus}
                    options={[
                      { value: "", label: "Tous les statuts" },
                      { value: "loaned", label: "Prêtés" },
                      ...Object.entries(statuses).map(([value, label]) => ({ value, label })),
                    ]}
                  />
                  <Button type="submit">{t("Filtrer")}</Button>
                </form>
              </search>
              <Show
                when={page().items.length}
                fallback={
                  <p class="empty">
                    {t(
                      "Aucun objet dans cette sélection. Ajoutez votre premier exemplaire ou modifiez les filtres.",
                    )}
                  </p>
                }
              >
                <div class="physical-gallery">
                  <For each={page().items}>
                    {(row) => (
                      <article class="physical-card collection-card">
                        <PhysicalImage row={row} api={m.api} fallback={props.cover?.(row)}>
                          {(src) => (
                            <div class="physical-card-art cover-corners">
                              <button
                                class="physical-open-cover"
                                aria-label={`${t("Ouvrir l’exemplaire")} ${row.item.title}`}
                                disabled={m.draftDirty() || m.busy()}
                                onClick={() => void m.open(row)}
                              >
                                <PhysicalCover row={row} src={src()} />
                              </button>
                              {props.actions?.(row)}
                            </div>
                          )}
                        </PhysicalImage>
                        <div class="physical-card-text">
                          <button
                            class="physical-title"
                            disabled={m.draftDirty() || m.busy()}
                            onClick={() => void m.open(row)}
                          >
                            {row.item.title}
                          </button>
                          <p>{row.item.artist || t("Artiste inconnu")}</p>
                          <div class="physical-badges">
                            <span>{t(formats[row.item.format])}</span>
                            <span>{t(statuses[row.item.status])}</span>
                            <Show when={row.item.condition.media}>
                              <span>
                                {t("Support")} {row.item.condition.media}
                              </span>
                            </Show>
                            <Show when={row.item.condition.sleeve}>
                              <span>
                                {t("Pochette")} {row.item.condition.sleeve}
                              </span>
                            </Show>
                          </div>
                          <Show when={row.item.location}>
                            <small>{row.item.location}</small>
                          </Show>
                          <Show when={row.loans.find((l) => l.returned === null)}>
                            {(l) => (
                              <small class="physical-loan">
                                {t("Prêté à")} {l().borrower} · {l().due || l().started}
                              </small>
                            )}
                          </Show>
                          <Show when={row.item.expected.some((c) => c.present < c.quantity)}>
                            <small>{t("Contenu incomplet")}</small>
                          </Show>
                        </div>
                      </article>
                    )}
                  </For>
                </div>
              </Show>
              <Show when={page().total > 50 || page().offset > 0}>
                <Pagination
                  offset={page().offset}
                  size={50}
                  total={page().total}
                  count={page().items.length}
                  busy={m.busy()}
                  onOffset={(offset) => void m.load({ offset: String(offset) })}
                />
              </Show>
            </>
          )}
        </Show>
        <Show when={m.busy() && !m.page()}>
          <PageLoader />
        </Show>
      </Show>
    </section>
  );
}

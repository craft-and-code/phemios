import { FileImportButton } from "./FileImportButton";
import { createUniqueId, For, Show, type JSX } from "solid-js";
import { ActionButton } from "./ActionButton";
import { Feedback } from "./Feedback";
import { Pagination } from "./Pagination";
import { t } from "../i18n";
import type { TemporaryDiscogsLogo } from "../library/discogs-label-logo";
import { LabelLogoView } from "./LabelLogoView";
import { DiscogsLogoCredit } from "./DiscogsLogoCredit";

export type MissingLabel = { reference: string; name: string; searchable: boolean };
export type MissingLabelPage = {
  offset: number;
  limit: number;
  total: number;
  items: MissingLabel[];
  max_import_bytes: number;
  import_supported: boolean;
};

/** Present Aède's missing logo inventory and explicit per-label actions. */
export function MissingLabelLogosView(props: {
  page?: MissingLabelPage | undefined;
  loading: boolean;
  refresh?: JSX.Element;
  unavailable?: boolean;
  writable: boolean;
  active?: string | undefined;
  searchSupported?: boolean;
  candidate?: (row: MissingLabel) => JSX.Element;
  error: string;
  message: string;
  discogs?: { reference: string; url: string } | undefined;
  preview?: (row: MissingLabel) => TemporaryDiscogsLogo | undefined;
  onPage: (offset: number) => void;
  onSearch: (label: MissingLabel) => void;
  onImport: (label: MissingLabel, file: File) => void;
}) {
  const heading = createUniqueId();
  return (
    <section class="doctor-report-card label-logo-report" aria-labelledby={heading}>
      <header class="doctor-report-toolbar">
        <h2 id={heading}>{t("Labels sans logo")}</h2>
        {props.refresh}
      </header>
      <Show when={props.unavailable && !props.loading}>
        <p class="muted">
          {t("Mettez à jour puis redémarrez Aède pour afficher les labels sans logo.")}
        </p>
      </Show>
      <Show when={props.loading && !props.page}>
        <p role="status">{t("Recherche des labels sans logo…")}</p>
      </Show>
      <Show when={props.writable && props.searchSupported === false}>
        <p class="notice">
          {t(
            "Mettez à jour puis redémarrez Aède pour prévisualiser les visuels avant de les enregistrer.",
          )}
        </p>
      </Show>
      <Feedback error persistent message={props.error} />
      <p role="status" hidden={!props.message}>
        {props.message}
      </p>
      <Show when={props.page}>
        {(page) => (
          <>
            <p class="muted">
              {page().total === 0
                ? t("Tous les labels ont un logo.")
                : t("{0} label(s) sans logo", page().total.toLocaleString())}
            </p>
            <Show when={page().items.length}>
              <ul class="label-logo-list">
                <For each={page().items}>
                  {(label) => {
                    const rowId = createUniqueId();
                    return (
                      <li>
                        <div class="label-logo-row">
                          <div class="label-logo-name">
                            <a
                              id={`${rowId}-name`}
                              class="metadata-link"
                              href={`#/label/${encodeURIComponent(label.reference)}`}
                            >
                              {label.name}
                            </a>
                            {props.candidate?.(label)}
                            <Show when={props.preview?.(label)}>
                              {(logo) => (
                                <div class="discogs-logo-preview">
                                  <LabelLogoView name={label.name} url={logo().url} />
                                  <DiscogsLogoCredit source={logo().source} />
                                </div>
                              )}
                            </Show>
                            <Show
                              when={
                                props.discogs?.reference === label.reference &&
                                !props.preview?.(label) &&
                                props.discogs.url
                              }
                            >
                              {(url) => (
                                <a
                                  class="metadata-link"
                                  href={url()}
                                  target="_blank"
                                  rel="noreferrer"
                                >
                                  {t("Consulter le label sur Discogs")}
                                </a>
                              )}
                            </Show>
                            <Show when={props.writable && !label.searchable}>
                              <small>
                                {t("Recherche automatique indisponible pour ce label.")}
                              </small>
                            </Show>
                          </div>
                          <Show when={props.writable}>
                            <div class="label-logo-actions">
                              <Show when={props.active === label.reference}>
                                <small role="status">{t("Opération en cours…")}</small>
                              </Show>
                              <Show when={label.searchable}>
                                <ActionButton
                                  icon="search"
                                  disabled={!!props.active || props.searchSupported === false}
                                  onClick={() => props.onSearch(label)}
                                >
                                  {t("Rechercher un logo")}
                                </ActionButton>
                              </Show>
                              <FileImportButton
                                name={label.name}
                                disabled={!!props.active || !page().import_supported}
                                onFile={(file) => props.onImport(label, file)}
                              />
                            </div>
                          </Show>
                        </div>
                      </li>
                    );
                  }}
                </For>
              </ul>
            </Show>
            <Show when={page().offset > 0 || page().total > page().limit}>
              <Pagination
                offset={page().offset}
                size={page().limit}
                total={page().total}
                count={page().items.length}
                busy={props.loading || !!props.active}
                onOffset={props.onPage}
              />
            </Show>
          </>
        )}
      </Show>
    </section>
  );
}

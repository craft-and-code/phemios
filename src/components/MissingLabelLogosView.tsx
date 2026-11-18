import { createSignal, createUniqueId, For, Show, type JSX } from "solid-js";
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
                    const [expanded, setExpanded] = createSignal(false);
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
                              <Show when={label.searchable}>
                                <ActionButton
                                  icon="search"
                                  disabled={!!props.active}
                                  onClick={() => props.onSearch(label)}
                                >
                                  {t("Rechercher un logo")}
                                </ActionButton>
                              </Show>
                              <ActionButton
                                id={`${rowId}-import`}
                                icon="upload"
                                aria-expanded={expanded()}
                                aria-controls={`${rowId}-form`}
                                disabled={!!props.active}
                                onClick={() => setExpanded((open) => !open)}
                              >
                                {t("Importer une image")}
                              </ActionButton>
                            </div>
                          </Show>
                        </div>
                        <Show when={props.writable}>
                          <div id={`${rowId}-form`} hidden={!expanded()}>
                            <form
                              class="label-logo-import"
                              method="post"
                              aria-labelledby={`${rowId}-import ${rowId}-name`}
                              onSubmit={(event) => {
                                event.preventDefault();
                                const input = event.currentTarget.elements.namedItem(
                                  "image",
                                ) as HTMLInputElement;
                                const file = input.files?.[0];
                                if (file) props.onImport(label, file);
                              }}
                            >
                              <label for={`${rowId}-file`}>{t("Fichier PNG ou JPEG")}</label>
                              <div class="label-logo-import-controls">
                                <input
                                  id={`${rowId}-file`}
                                  name="image"
                                  type="file"
                                  accept="image/png,image/jpeg"
                                  required
                                  disabled={!!props.active}
                                />
                                <ActionButton type="submit" disabled={!!props.active}>
                                  {t("Importer")}
                                </ActionButton>
                              </div>
                            </form>
                          </div>
                          <Show when={props.active === label.reference}>
                            <small role="status">{t("Opération en cours…")}</small>
                          </Show>
                        </Show>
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

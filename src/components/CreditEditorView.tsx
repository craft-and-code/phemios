import { For, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { Pagination } from "./Pagination";
import { CatalogueDisclosure } from "./CatalogueDisclosure";
import { ActionButton } from "./ActionButton";
import type { CreditPage, CreditRow } from "../library/library-tools";
/** Shared disclosure keeps its refresh action aligned with the heading in every detail view. */
export function CreditEditorPanel(props: {
  children: JSX.Element;
  refresh: JSX.Element;
  onToggle?: (open: boolean) => void;
}) {
  return (
    <CatalogueDisclosure
      class="library-tools-panel credit-editor-panel"
      onToggle={(event) => props.onToggle?.(event.currentTarget.open)}
      heading={
        <>
          <span>{t("Corriger les crédits")}</span>
          <span
            class="credit-editor-refresh"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {props.refresh}
          </span>
        </>
      }
    >
      {props.children}
    </CatalogueDisclosure>
  );
}
/** A compact correction surface; tags remain immutable and exclusions retain source evidence. */
export function CreditEditorView(props: {
  page?: CreditPage | undefined;
  busy: boolean;
  artist: string;
  role: string;
  instrument: string;
  mbid: string;
  scope?: "edition" | "recording" | "work";
  onDelete?: (row: CreditRow) => void;
  onField: (key: "artist" | "role" | "instrument" | "mbid", value: string) => void;
  onAdd: () => void;
  onOffset: (offset: number) => void;
  onExclude: (id: string, excluded: boolean) => void;
}) {
  return (
    <div class="library-tools credit-editor">
      <p class="muted">
        {t(
          "Ces corrections sont partagées dans Aède. Les étiquettes des fichiers audio ne sont pas modifiées.",
        )}
      </p>
      <p class="muted">
        {t(
          props.scope === "edition"
            ? "Ces crédits concernent cette édition de l’album, pas automatiquement chacune de ses pistes."
            : props.scope === "work"
              ? "Ces crédits concernent l’œuvre musicale, indépendamment de ses interprétations."
              : "Ces crédits concernent cet enregistrement, indépendamment des éditions qui le contiennent.",
        )}
      </p>
      <Show when={props.page}>
        {(page) => (
          <>
            <div class="credit-editor-rows">
              <For each={page().items}>
                {(row) => (
                  <div class="credit-editor-row">
                    <div>
                      <strong>{row.artist}</strong>
                      <small>
                        {row.role}
                        {row.attributes.length ? ` · ${row.attributes.join(", ")}` : ""} ·{" "}
                        {row.source}
                      </small>
                    </div>
                    <Show
                      when={row.source !== "tags"}
                      fallback={<span class="muted">{t("Lu dans le fichier")}</span>}
                    >
                      <div class="credit-editor-row-actions">
                        <Show when={!row.removable || row.excluded}>
                          <ActionButton
                            icon={row.excluded ? "undo" : "minus"}
                            disabled={props.busy}
                            onClick={() => props.onExclude(row.id, !row.excluded)}
                          >
                            {row.excluded ? t("Rétablir le crédit") : t("Exclure le crédit")}
                          </ActionButton>
                        </Show>
                        <Show when={row.removable && props.onDelete}>
                          <ActionButton
                            icon="trash"
                            disabled={props.busy}
                            onClick={() => props.onDelete?.(row)}
                          >
                            {t("Supprimer définitivement")}
                          </ActionButton>
                        </Show>
                      </div>
                    </Show>
                  </div>
                )}
              </For>
            </div>
            <Show when={page().total > page().items.length}>
              <Pagination
                offset={page().offset}
                size={page().size}
                total={page().total}
                count={page().items.length}
                busy={props.busy}
                onOffset={props.onOffset}
              />
            </Show>
            <form
              class="library-tools-form"
              method="post"
              aria-label={t("Corriger les crédits")}
              onSubmit={(event) => {
                event.preventDefault();
                props.onAdd();
              }}
            >
              <label>
                {t("Personne créditée")}
                <input
                  required
                  maxLength={512}
                  autocomplete="off"
                  value={props.artist}
                  onInput={(event) => props.onField("artist", event.currentTarget.value)}
                />
              </label>
              <label>
                {t("Rôle")}
                <input
                  required
                  maxLength={128}
                  autocomplete="off"
                  placeholder="producer, composer, instrument…"
                  value={props.role}
                  onInput={(event) => props.onField("role", event.currentTarget.value)}
                />
              </label>
              <label>
                {t("Instrument, facultatif")}
                <input
                  maxLength={512}
                  autocomplete="off"
                  value={props.instrument}
                  onInput={(event) => props.onField("instrument", event.currentTarget.value)}
                />
              </label>
              <label>
                {t("Identifiant MusicBrainz de la personne, facultatif")}
                <input
                  maxLength={2048}
                  pattern={String.raw`\s*(?:[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}|https?://musicbrainz\.org/artist/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}/?)?\s*`}
                  onInvalid={(event) =>
                    event.currentTarget.setCustomValidity(
                      t(
                        "Identifiant MusicBrainz invalide : indiquez un UUID ou le lien MusicBrainz d’un artiste, ou laissez ce champ vide.",
                      ),
                    )
                  }
                  autocomplete="off"
                  value={props.mbid}
                  onInput={(event) => {
                    event.currentTarget.setCustomValidity("");
                    props.onField("mbid", event.currentTarget.value);
                  }}
                />
              </label>
              <div class="library-tools-actions">
                <ActionButton
                  type="submit"
                  icon="plus"
                  disabled={props.busy || !props.artist.trim() || !props.role.trim()}
                >
                  {t("Ajouter le crédit")}
                </ActionButton>
              </div>
            </form>
          </>
        )}
      </Show>
    </div>
  );
}

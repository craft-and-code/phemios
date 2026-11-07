import { For, Show } from "solid-js";
import { t } from "../i18n";
import { Pagination } from "./Pagination";
import { ActionButton } from "./ActionButton";
import type { CreditPage } from "../library/library-tools";
/** A compact correction surface; tags remain immutable and exclusions retain source evidence. */
export function CreditEditorView(props: {
  page?: CreditPage | undefined;
  busy: boolean;
  artist: string;
  role: string;
  instrument: string;
  mbid: string;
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
                      <ActionButton
                        icon={row.excluded ? "undo" : "minus"}
                        disabled={props.busy}
                        onClick={() => props.onExclude(row.id, !row.excluded)}
                      >
                        {row.excluded ? t("Rétablir le crédit") : t("Exclure le crédit")}
                      </ActionButton>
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
                  maxLength={36}
                  autocomplete="off"
                  value={props.mbid}
                  onInput={(event) => props.onField("mbid", event.currentTarget.value)}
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

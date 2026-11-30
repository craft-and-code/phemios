import { For, Show, createUniqueId } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { TagCell } from "./TagCell";
import { t } from "../i18n";
import type { createTagEditor } from "./controller";
/** Native extra values load explicitly; catalogue preview keys never pretend to be native tags. */
export function TagAdvancedValues(props: { editor: ReturnType<typeof createTagEditor> }) {
  const e = props.editor;
  const rows = () => e.rows().filter((row) => e.selected().includes(row.reference));
  return (
    <details class="tag-editor-extended">
      <summary>{t("Valeurs des tags étendus de la sélection")}</summary>
      <Show when={rows().some((row) => row.snapshot.revision === null)}>
        <Button disabled={!e.writable()} onClick={() => void e.verify().catch(() => {})}>
          {t("Lire les tags des fichiers")}
        </Button>
      </Show>
      <For each={rows()}>
        {(row) => (
          <section>
            <h3>
              {row.file_name} · {row.snapshot.format}
            </h3>
            <dl>
              <For
                each={[
                  ...new Set([...Object.keys(row.snapshot.fields), ...Object.keys(row.draft)]),
                ].filter((key) => key.startsWith("extra:"))}
              >
                {(key) => {
                  const id = createUniqueId();
                  return (
                    <div>
                      <dt>
                        <label for={id}>{key.slice(6)}</label>
                      </dt>
                      <dd>
                        <TagCell
                          id={id}
                          label={`${key.slice(6)} · ${row.file_name}`}
                          field={key}
                          values={row.draft[key] ?? []}
                          original={row.snapshot.fields[key] ?? []}
                          changed={e.changed(row, key)}
                          disabled={!e.writable() || !!row.readOnly}
                          onChange={(values) => e.change(row.reference, key, values)}
                          onRestore={() => e.restore(row.reference, key)}
                        />
                      </dd>
                    </div>
                  );
                }}
              </For>
            </dl>
          </section>
        )}
      </For>
    </details>
  );
}

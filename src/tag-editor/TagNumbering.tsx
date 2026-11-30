import { createSignal } from "solid-js";
import { Button } from "../../packages/ui/Button";
import { TagClearField } from "./TagClearField";
import { t } from "../i18n";
import type { createTagEditor } from "./controller";
/** Explicit numbering follows the selected rows in the current visible order. */
export function TagNumbering(props: {
  editor: ReturnType<typeof createTagEditor>;
  order: () => string[];
}) {
  const [first, setFirst] = createSignal<number | undefined>(1);
  const valid = () =>
    first() !== undefined &&
    Number.isInteger(first()) &&
    first()! >= 1 &&
    first()! + props.editor.selected().length <= 65536;
  return (
    <details class="tag-numbering">
      <summary>{t("Numéroter les pistes")}</summary>
      <div class="tag-numbering-controls">
        <label>
          {t("Début")}
          <TagClearField
            label={t("Premier numéro de piste")}
            value={first()?.toString() ?? ""}
            disabled={!props.editor.writable()}
            onClear={() => setFirst(undefined)}
          >
            <input
              type="number"
              aria-label={t("Premier numéro de piste")}
              min="1"
              max="65535"
              value={first() ?? ""}
              disabled={!props.editor.writable()}
              onInput={(e) =>
                setFirst(
                  e.currentTarget.value.trim() && Number.isFinite(Number(e.currentTarget.value))
                    ? Number(e.currentTarget.value)
                    : undefined,
                )
              }
            />
          </TagClearField>
        </label>
        <Button
          disabled={!props.editor.writable() || !props.editor.selected().length || !valid()}
          onClick={() => {
            const start = first();
            if (start !== undefined && valid()) props.editor.number(start, props.order());
          }}
        >
          {t("Appliquer")}
        </Button>
      </div>
    </details>
  );
}

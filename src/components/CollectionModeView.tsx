import { createEffect, createSignal, Show } from "solid-js";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import { ConfirmationDialog } from "./ConfirmationDialog";
import { t } from "../i18n";
/** Mode is informational; explicit editing actions require confirmation before changing membership. */
export function CollectionModeView(props: {
  name: string;
  kind: "smart" | "manual";
  count?: number | undefined;
  canRestore: boolean;
  editing: boolean;
  disabled: boolean;
  disabledReason?: string | undefined;
  busy: boolean;
  error: string;
  onFreeze: () => void;
  onRestore: () => void;
}) {
  const [intent, setIntent] = createSignal<"freeze" | "restore">();
  let action: HTMLButtonElement | undefined;
  const close = () => {
    setIntent(undefined);
    action?.focus();
  };
  createEffect(() => {
    if (!props.editing || props.disabled || props.busy) setIntent(undefined);
  });
  return (
    <div class="collection-mode" title={props.disabledReason}>
      <span class="collection-kind" data-kind={props.kind}>
        <Icon name={props.kind === "manual" ? "folder" : "sparkles"} />
        {props.kind === "manual" ? t("Manuelle") : t("Intelligente")}
      </span>
      <Show when={props.editing && (props.kind === "smart" || props.canRestore)}>
        <button
          type="button"
          class="collection-freeze-action"
          ref={(value) => {
            action = value;
          }}
          aria-label={
            props.kind === "smart"
              ? t("Figer la collection {0}", props.name)
              : t("Réactiver la règle de {0}", props.name)
          }
          title={props.disabledReason}
          disabled={props.disabled || props.busy}
          onClick={() => setIntent(props.kind === "smart" ? "freeze" : "restore")}
        >
          <Icon name={props.kind === "smart" ? "snowflake" : "refresh"} />
          {props.kind === "smart" ? t("Figer") : t("Réactiver la règle")}
        </button>
      </Show>
      <Show when={intent()}>
        {(held) => (
          <ConfirmationDialog
            title={
              held() === "freeze"
                ? t("Figer la collection « {0} » ?", props.name)
                : t("Réactiver la règle de « {0} » ?", props.name)
            }
            description={
              held() === "freeze"
                ? t(
                    "Les pistes actuelles seront conservées. La règle d’origine pourra être réactivée.",
                  )
                : t("La règle remplacera vos ajustements manuels. Continuer ?")
            }
            confirmLabel={held() === "freeze" ? t("Figer") : t("Réactiver la règle")}
            onCancel={close}
            onConfirm={() => {
              const operation = held();
              close();
              if (operation === "freeze") props.onFreeze();
              else props.onRestore();
            }}
          />
        )}
      </Show>
      <Feedback error persistent message={props.error} />
    </div>
  );
}

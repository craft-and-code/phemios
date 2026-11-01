import { createEffect, createSignal, createUniqueId, onCleanup, Show } from "solid-js";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
/** One labelled mode badge reveals secondary actions, keeping a single creation entry point. */
export function CollectionModeView(props: {
  name: string;
  kind: "smart" | "manual";
  count?: number | undefined;
  canRestore: boolean;
  disabled: boolean;
  disabledReason?: string | undefined;
  busy: boolean;
  error: string;
  onFreeze: () => void;
  onEdit: () => void;
  onRestore: () => void;
}) {
  let container: HTMLDivElement | undefined;
  let trigger: HTMLButtonElement | undefined;
  let restoreAction: HTMLButtonElement | undefined;
  let restoreStart: HTMLButtonElement | undefined;
  const id = createUniqueId();
  const [open, setOpen] = createSignal(false),
    [restore, setRestore] = createSignal(false);
  const label = () => (props.kind === "manual" ? t("Manuelle") : t("Intelligente"));
  const close = (focus = false) => {
    setOpen(false);
    setRestore(false);
    if (focus) trigger?.focus();
  };
  createEffect(() => {
    if (restore()) restoreAction?.focus();
  });
  createEffect(() => {
    if (!open()) return;
    const outside = (event: PointerEvent) => {
      if (!container?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", outside, true);
    onCleanup(() => document.removeEventListener("pointerdown", outside, true));
  });
  return (
    <div
      class="collection-mode"
      title={props.disabledReason}
      ref={(value) => {
        container = value;
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && open()) {
          event.stopPropagation();
          close();
          trigger?.focus();
        }
      }}
    >
      <button
        type="button"
        class="collection-kind"
        aria-label={t("Mode de {0} : {1}", props.name, label())}
        aria-expanded={open()}
        aria-controls={id}
        aria-busy={props.busy || undefined}
        disabled={props.disabled || props.busy}
        onClick={() => {
          setRestore(false);
          setOpen(!open());
        }}
        ref={(value) => {
          trigger = value;
        }}
      >
        <Icon name={props.kind === "manual" ? "folder" : "sparkles"} />
        {label()}
        <Icon name="chevron-down" />
      </button>
      <Show when={props.kind === "smart"}>
        <button
          type="button"
          class="collection-freeze-action"
          aria-label={t("Figer la collection {0}", props.name)}
          title={props.disabledReason || t("Figer les résultats actuels")}
          disabled={props.disabled || props.busy}
          aria-busy={props.busy || undefined}
          onClick={() => {
            close(true);
            props.onFreeze();
          }}
        >
          <Icon name="snowflake" />
          {t("Figer")}
        </button>
      </Show>
      <Show when={open()}>
        <div
          id={id}
          class="collection-mode-options"
          role="group"
          aria-label={t("Mode de la collection")}
        >
          <Show
            when={props.kind === "smart"}
            fallback={
              <>
                <p>{t("Contenu choisi manuellement. Aucun ajout automatique.")}</p>
                <Show when={props.count !== undefined}>
                  <small>{t("{0} pistes enregistrées", props.count ?? 0)}</small>
                </Show>
                <button
                  type="button"
                  onClick={() => {
                    close(true);
                    props.onEdit();
                  }}
                >
                  {t("Modifier le contenu")}
                </button>
                <Show when={props.canRestore}>
                  <Show
                    when={restore()}
                    fallback={
                      <button
                        type="button"
                        ref={(element) => {
                          restoreStart = element;
                        }}
                        onClick={() => setRestore(true)}
                      >
                        {t("Réactiver la règle d’origine…")}
                      </button>
                    }
                  >
                    <p>{t("La règle remplacera vos ajustements manuels. Continuer ?")}</p>
                    <button
                      type="button"
                      ref={(element) => {
                        restoreAction = element;
                      }}
                      onClick={() => {
                        close(true);
                        props.onRestore();
                      }}
                    >
                      {t("Réactiver la règle")}
                    </button>
                    <button
                      type="button"
                      class="quiet"
                      onClick={() => {
                        setRestore(false);
                        queueMicrotask(() => restoreStart?.focus());
                      }}
                    >
                      {t("Annuler")}
                    </button>
                  </Show>
                </Show>
              </>
            }
          >
            <p>{t("Le contenu suit automatiquement les critères enregistrés.")}</p>
            <button
              type="button"
              onClick={() => {
                close(true);
                props.onEdit();
              }}
            >
              {t("Modifier la règle")}
            </button>

            <small>{t("La règle sera conservée pour pouvoir la réactiver.")}</small>
          </Show>
        </div>
      </Show>
      <Feedback error persistent message={props.error} />
    </div>
  );
}

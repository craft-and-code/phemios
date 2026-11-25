import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { Button } from "../../../packages/ui/Button";
import { t } from "../../i18n";
import { errorMessage } from "../../library/aede-availability";
import { ConfirmationDialog } from "../ConfirmationDialog";
import { Feedback } from "../Feedback";
import { Icon } from "../Icon";
import { MediaList } from "./MediaList";
import { ResourceView } from "./ResourceView";
import type { HomeDashboardProps } from "./types";

/** Confirm one clear of the currently displayed account and library. */
export function ListenLaterWidget(props: { host: HomeDashboardProps }) {
  const empty = { status: "ready", value: [] } as const;
  const resource = () => props.host.data.listenLater ?? empty;
  const [intent, setIntent] = createSignal<{ identity: unknown }>();
  const [pending, setPending] = createSignal(false);
  const [error, setError] = createSignal("");
  const label = () => t("Vider la liste À écouter plus tard");
  const disabled = () =>
    !resource().value?.length || props.host.listenLaterBusy || !props.host.onListenLaterClear;
  let heading: HTMLHeadingElement | undefined;
  let live = true;
  onCleanup(() => {
    live = false;
  });
  createEffect(() => {
    void props.host.identity;
    setIntent(undefined);
    setPending(false);
    setError("");
  });
  function close() {
    setIntent(undefined);
    setError("");
  }
  async function confirm() {
    const held = intent();
    const clear = props.host.onListenLaterClear;
    if (!held || !clear || held.identity !== props.host.identity || pending() || disabled()) return;
    const current = () => live && intent() === held && props.host.identity === held.identity;
    setPending(true);
    setError("");
    try {
      if ((await clear()) && current()) {
        close();
        queueMicrotask(() => {
          if (live && props.host.identity === held.identity) heading?.focus();
        });
      } else if (current()) {
        setError(
          props.host.data.listenLater?.incomplete ||
            t("La liste n’a pas pu être vidée. Réessayez."),
        );
      }
    } catch (failure) {
      if (current()) setError(errorMessage(failure));
    } finally {
      if (live && props.host.identity === held.identity) setPending(false);
    }
  }
  return (
    <section class="home-listen-later" aria-label={t("À écouter plus tard")}>
      <header class="home-listen-later-heading">
        <h3
          ref={(element) => {
            heading = element;
          }}
          tabindex="-1"
        >
          <Icon name="listen-later" />
          {t("À écouter plus tard")}
        </h3>
        <Button
          tone="ghost"
          aria-haspopup="dialog"
          disabled={disabled() || pending()}
          onClick={() => setIntent({ identity: props.host.identity })}
        >
          {t("Vider la liste")}
        </Button>
      </header>
      <ResourceView compactLoading unavailableIcon="listen-later" resource={resource()}>
        {(items) => (
          <Show
            when={items().length}
            fallback={
              <p>
                {t(
                  "Ajoutez des artistes, albums, pistes ou radios avec l’icône « À écouter plus tard » des pochettes.",
                )}
              </p>
            }
          >
            <MediaList
              items={items()}
              actions={props.host}
              fallbackIcon="listen-later"
              onRemove={props.host.onListenLaterRemove}
              removeBusy={props.host.listenLaterBusy}
            />
          </Show>
        )}
      </ResourceView>
      <Show when={intent() && intent()!.identity === props.host.identity}>
        <ConfirmationDialog
          title={label()}
          description={t(
            "Tous les éléments de cette liste seront retirés pour la bibliothèque affichée.",
          )}
          confirmLabel={t("Tout retirer")}
          busy={pending()}
          onCancel={close}
          onConfirm={() => void confirm()}
        >
          <Show when={error()}>
            {(message) => <Feedback error persistent message={message()} />}
          </Show>
        </ConfirmationDialog>
      </Show>
    </section>
  );
}

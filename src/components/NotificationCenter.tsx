import { NotificationText, NotificationToast } from "./NotificationMessage";
import {
  createEffect,
  createMemo,
  createSignal,
  createUniqueId,
  on,
  For,
  onCleanup,
  onMount,
  untrack,
  Show,
} from "solid-js";
import { IconButton } from "../../packages/ui/IconButton";
import { Button } from "../../packages/ui/Button";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { t } from "../i18n";
import { Icon } from "./Icon";
import { useNotifications } from "./NotificationProvider";

/** Global entry point and nonmodal history; the shell owns its lifetime, never a catalogue view. */
export function NotificationBell() {
  const center = useNotifications();
  if (!center) return null;
  const id = createUniqueId();
  let trigger!: HTMLButtonElement, panel!: HTMLDialogElement;
  const [open, setOpen] = createSignal(false);
  let openedFor = center.identity();
  const focusClose = (owner: object) => {
    queueMicrotask(() => {
      if (owner === center.identity() && open())
        panel
          .querySelector<HTMLButtonElement>(".notification-heading .icon-close")
          ?.focus({ preventScroll: true });
    });
  };
  function close() {
    if (typeof panel.hidePopover === "function") panel.hidePopover();
    setOpen(false);
    trigger.focus({ preventScroll: true });
  }
  createEffect(
    on(
      center.identity,
      () => {
        if (typeof panel.hidePopover === "function") panel.hidePopover();
        setOpen(false);
      },
      { defer: true },
    ),
  );
  createEffect(() => {
    if (center.unread() && open()) untrack(() => center.readAll(openedFor));
  });
  onMount(() => {
    if (typeof panel.hidePopover === "function") return;
    const escape = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        open() &&
        !document.querySelector("dialog[open]")
      ) {
        event.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", escape);
    onCleanup(() => document.removeEventListener("keydown", escape));
  });
  return (
    <>
      <span class="notification-trigger">
        <IconButton
          ref={(element) => {
            trigger = element;
          }}
          size="row"
          label={t("Messages")}
          icon={<Icon name="bell" />}
          aria-haspopup="dialog"
          aria-expanded={open()}
          aria-controls={id}
          onClick={() => {
            if (open()) {
              close();
              return;
            }
            openedFor = center.identity();
            setOpen(true);
            center.readAll(openedFor);
            if (typeof panel.showPopover === "function") panel.showPopover();
            trigger.focus({ preventScroll: true });
          }}
        />
        <Show when={center.unread()}>
          <span class="notification-count" aria-label={t("{0} messages non lus", center.unread())}>
            {center.unread()}
          </span>
        </Show>
      </span>
      <dialog
        ref={(element) => {
          panel = element;
        }}
        id={id}
        popover="auto"
        class="notification-history"
        data-open={open()}
        aria-labelledby={`${id}-heading`}
        onToggle={() => {
          if (typeof panel.showPopover === "function")
            setOpen(openedFor === center.identity() && panel.matches(":popover-open"));
        }}
      >
        <header class="notification-heading">
          <div>
            <h2 id={`${id}-heading`}>{t("Messages")}</h2>
            <p class="muted">{t("Les 50 derniers messages de ce compte")}</p>
          </div>
          <button
            type="button"
            class="icon-button quiet icon-close"
            aria-label={t("Fermer")}
            title={t("Fermer")}
            onClick={close}
          >
            <Icon name="close" />
          </button>
        </header>
        <div class="notification-preference">
          <CheckboxRow
            checked={center.confirmationToasts()}
            onChange={(event) => {
              center.setConfirmationToasts(event.currentTarget.checked);
              // A refused write leaves the signal unchanged, so restore the native checkbox too.
              event.currentTarget.checked = center.confirmationToasts();
            }}
          >
            {t("Afficher les confirmations à l’écran")}
          </CheckboxRow>
          <p class="muted">
            {t("Désactivé : seules les erreurs s’affichent. Les confirmations restent ici.")}
          </p>
          <Show when={center.preferenceError()}>
            <p role="alert" class="notification-storage-error">
              {center.preferenceError()}
            </p>
          </Show>
        </div>
        <Show when={center.storageError()}>
          <p role="alert" class="notification-storage-error">
            {center.storageError()}
          </p>
        </Show>
        <Show when={center.identity()} keyed>
          <ol class="notification-list">
            <For each={center.entries().map((entry) => entry.id)}>
              {(id) => (
                <li>
                  <NotificationText entry={center.entries().find((entry) => entry.id === id)!} />
                </li>
              )}
            </For>
          </ol>
        </Show>
        <Show when={!center.entries().length}>
          <p class="notification-empty">{t("Aucun message pour le moment.")}</p>
        </Show>
        <footer>
          <Button
            disabled={!center.entries().length && !center.storageError()}
            onClick={(event) => {
              const owner = openedFor;
              const focused = event.currentTarget === document.activeElement;
              center.clear(owner);
              if (focused) focusClose(owner);
            }}
          >
            {t("Effacer l’historique")}
          </Button>
        </footer>
      </dialog>
    </>
  );
}

/** One persistent live region; native top layer where available, fixed-position fallback otherwise. */
export function NotificationToasts() {
  const center = useNotifications();
  if (!center) return null;
  let container!: HTMLDivElement;
  const [modal, setModal] = createSignal(false);
  const rows = createMemo(() =>
    center.toasts().flatMap((id) => center.entries().find((row) => row.id === id) ?? []),
  );
  onMount(() => {
    const update = () => setModal(!!document.querySelector("dialog[open]"));
    const observer = new MutationObserver(update);
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["open"],
    });
    update();
    onCleanup(() => observer.disconnect());
  });
  createEffect(() => {
    const visible = rows().length > 0 && !modal();
    if (typeof container.showPopover !== "function") return;
    if (visible) container.showPopover();
    else container.hidePopover();
  });
  onCleanup(() => {
    if (typeof container.hidePopover === "function") container.hidePopover();
  });
  return (
    <>
      <span class="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {!modal() ? rows().at(-1)?.message : ""}
      </span>
      <div
        ref={(element) => {
          container = element;
        }}
        popover="manual"
        class="notification-toasts"
        data-open={rows().length > 0 && !modal()}
        role="region"
        aria-label={t("Notifications")}
      >
        <div>
          <Show when={center.identity()} keyed>
            {(owner) => (
              <For each={center.toasts()}>
                {(id) => {
                  // Overflow can retire a focused toast without invoking its Close handler.
                  onCleanup(() => {
                    const focused = document.activeElement;
                    if (
                      !container.contains(focused) ||
                      focused
                        ?.closest(".notification-toast")
                        ?.getAttribute("data-notification-id") !== id
                    )
                      return;
                    queueMicrotask(() => {
                      if (
                        owner !== center.identity() ||
                        !container.isConnected ||
                        (document.activeElement !== document.body &&
                          document.activeElement !== focused)
                      )
                        return;
                      const next =
                        container.querySelector<HTMLButtonElement>("button") ??
                        document.querySelector<HTMLButtonElement>(".notification-trigger button");
                      next?.focus({ preventScroll: true });
                    });
                  });
                  return (
                    <NotificationToast
                      entry={center.entries().find((entry) => entry.id === id)!}
                      paused={modal()}
                      onClose={(acknowledged) => center.dismiss(id, owner, acknowledged)}
                    />
                  );
                }}
              </For>
            )}
          </Show>
        </div>
      </div>
    </>
  );
}

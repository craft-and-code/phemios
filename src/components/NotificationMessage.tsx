import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { IconButton } from "../../packages/ui/IconButton";
import { Button } from "../../packages/ui/Button";
import { t, locale } from "../i18n";
import { notificationPreview, createNotificationLifetime } from "../library/notifications";
import { aedeDiagnostics, isAedeDiagnosticError } from "../library/aede-diagnostics";
import type { NotificationEntry } from "../library/notifications";
import { Icon } from "./Icon";

/** Literal bounded diagnostics, shared by history and active notifications. */
export function NotificationText(props: { entry: NotificationEntry }) {
  const [copyError, setCopyError] = createSignal(false);
  const [copied, setCopied] = createSignal(false);
  const short = createMemo(() => notificationPreview(props.entry.message));
  let copyRevision = 0;
  let resetCopy: ReturnType<typeof setTimeout> | undefined;
  const clearCopy = () => {
    copyRevision++;
    clearTimeout(resetCopy);
    setCopied(false);
    setCopyError(false);
  };
  createEffect(() => {
    void props.entry.id;
    void props.entry.message;
    clearCopy();
  });
  onCleanup(clearCopy);
  async function copy() {
    clearCopy();
    const entry = props.entry;
    const operation = copyRevision;
    const isCurrent = () =>
      operation === copyRevision &&
      props.entry.id === entry.id &&
      props.entry.message === entry.message;
    try {
      await navigator.clipboard.writeText(entry.message);
      if (!isCurrent()) return;
      setCopied(true);
      resetCopy = setTimeout(() => setCopied(false), 2500);
    } catch {
      if (isCurrent()) setCopyError(true);
    }
  }
  return (
    <div class="notification-text" data-kind={props.entry.kind}>
      <div class="notification-meta">
        <Icon
          name={
            props.entry.kind === "error"
              ? "missing"
              : props.entry.kind === "success"
                ? "check"
                : "info"
          }
        />
        <strong>{props.entry.title}</strong>
        <time dateTime={new Date(props.entry.at).toISOString()}>
          {new Date(props.entry.at).toLocaleString(locale(), {
            day: "2-digit",
            month: "2-digit",
            hour: "2-digit",
            minute: "2-digit",
          })}
        </time>
      </div>
      <div class="notification-body">
        <p>{short()}</p>
        <IconButton
          class="notification-copy"
          size="compact"
          label={t("Copier le message")}
          icon={<Icon name={copied() ? "check" : "copy"} />}
          onClick={() => void copy()}
        />
      </div>
      <Show when={props.entry.count > 1}>
        <small class="muted">{t("{0} occurrences", props.entry.count)}</small>
      </Show>
      <Show when={isAedeDiagnosticError(props.entry.message)}>
        <Button onClick={aedeDiagnostics.open}>{t("Voir le diagnostic")}</Button>
      </Show>
      <Show when={short() !== props.entry.message}>
        <details>
          <summary>{t("Détails")}</summary>
          <pre>{props.entry.message}</pre>
        </details>
      </Show>
      <span class="sr-only" role="status">
        {copied() ? t("Copié") : ""}
      </span>
      <Show when={copyError()}>
        <p role="alert">{t("Copie impossible. Sélectionnez le texte pour le copier.")}</p>
      </Show>
    </div>
  );
}

/** All notification kinds expire after five readable seconds, without deleting their history. */
export function NotificationToast(props: {
  entry: NotificationEntry;
  paused: boolean;
  onClose: (acknowledged: boolean) => void;
}) {
  const [hovered, setHovered] = createSignal(false),
    [focused, setFocused] = createSignal(false);
  const state = createNotificationLifetime(
    () => props.entry,
    () => props.paused || hovered() || focused(),
  );
  createEffect(() => {
    if (!state.visible()) props.onClose(false);
  });
  return (
    <article
      class="notification-toast"
      data-notification-id={props.entry.id}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocusIn={() => setFocused(true)}
      onFocusOut={(event) =>
        setFocused(event.currentTarget.contains(event.relatedTarget as Node | null))
      }
    >
      <NotificationText entry={props.entry} />
      <IconButton
        tone="close"
        size="row"
        label={t("Masquer la notification")}
        icon={<Icon name="close" />}
        onClick={() => props.onClose(true)}
      />
    </article>
  );
}

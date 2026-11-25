import { createEffect, createSignal, onCleanup } from "solid-js";
import { IconButton } from "../../packages/ui/IconButton";
import { t } from "../i18n";
import { Icon } from "./Icon";
import "./CopyTextButton.css";
/** Copy only on an explicit gesture, retaining focus and visible success/failure feedback. */
export function CopyTextButton(props: {
  text: string;
  label: string;
  onCopy: (text: string) => Promise<void>;
}) {
  const [status, setStatus] = createSignal("");
  const [copied, setCopied] = createSignal(false);
  let lastMessage = "";
  let revision = 0,
    timer: ReturnType<typeof setTimeout> | undefined;
  const reset = () => {
    revision++;
    clearTimeout(timer);
    setStatus("");
    setCopied(false);
  };
  createEffect(() => {
    void props.text;
    reset();
  });
  onCleanup(reset);
  function announce(message: string) {
    const next = message === lastMessage ? message + "\u00a0" : message;
    lastMessage = next;
    setStatus(next);
  }
  async function copy() {
    const text = props.text,
      ticket = ++revision;
    if (!text) return;
    clearTimeout(timer);
    try {
      await props.onCopy(text);
      if (ticket !== revision) return;
      setCopied(true);
      announce(t("Copié"));
    } catch {
      if (ticket !== revision) return;
      setCopied(false);
      announce(t("La copie a échoué."));
    }
    timer = setTimeout(reset, 2500);
  }
  return (
    <span class="copy-text-action">
      <IconButton
        class="icon-button quiet"
        label={props.label}
        disabled={!props.text}
        icon={<Icon name={copied() ? "check" : "copy"} />}
        onClick={() => void copy()}
      />
      <span class="copy-text-feedback" role="status">
        {status()}
      </span>
    </span>
  );
}

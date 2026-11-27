import {
  createEffect,
  createSignal,
  createUniqueId,
  onCleanup,
  onMount,
  splitProps,
  type JSX,
} from "solid-js";
import { IconButton } from "../../packages/ui/IconButton";
import { Icon } from "./Icon";
import { t } from "../i18n";
import "./PasswordInput.css";

/** Preserve the native input and form semantics while revealing only the current draft. */
export function PasswordInput(
  props: Omit<JSX.InputHTMLAttributes<HTMLInputElement>, "type"> & { label: string },
) {
  const [own, input] = splitProps(props, ["class", "label", "id"]);
  const fallbackId = createUniqueId();
  const id = () => own.id ?? fallbackId;
  const [visible, setVisible] = createSignal(false);
  let container!: HTMLSpanElement;
  const hide = () => setVisible(false);
  createEffect(() => {
    if (props.value === "") hide();
  });
  onMount(() => {
    const form = container.closest("form");
    form?.addEventListener("reset", hide);
    onCleanup(() => form?.removeEventListener("reset", hide));
  });
  return (
    <span class="password-field">
      <label for={id()}>{own.label}</label>
      <span
        class="password-input"
        ref={(element) => {
          container = element;
        }}
      >
        <input {...input} id={id()} class={own.class} type={visible() ? "text" : "password"} />
        <IconButton
          class="password-reveal"
          size="compact"
          icon={<Icon name={visible() ? "eye-off" : "eye"} />}
          label={visible() ? t("Masquer le mot de passe") : t("Afficher le mot de passe")}
          aria-pressed={visible()}
          aria-controls={id()}
          disabled={!!props.disabled || !!props.readOnly}
          onClick={() => setVisible(!visible())}
        />
      </span>
    </span>
  );
}

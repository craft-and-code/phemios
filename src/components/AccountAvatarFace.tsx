import "./AccountAvatarFace.css";
import { createEffect, createSignal, Show } from "solid-js";
import { Icon } from "./Icon";
/** Passive avatar rendering is shared by Home and its header shortcut; retired image errors stay retired. */
export function AccountAvatarFace(props: {
  name: string;
  url?: string | undefined;
  identity?: unknown;
}) {
  const [failed, setFailed] = createSignal(false);
  createEffect(() => {
    void props.url;
    void props.identity;
    setFailed(false);
  });
  const initials = () =>
    props.name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => Array.from(part)[0] ?? "")
      .join("")
      .toLocaleUpperCase();
  return (
    <Show
      when={!failed() ? props.url : undefined}
      fallback={<span class="avatar-initials">{initials() || <Icon name="user" />}</span>}
      keyed
    >
      {(url) => {
        const identity = props.identity;
        return (
          <img
            src={url}
            alt=""
            decoding="async"
            referrerPolicy="no-referrer"
            onError={() => {
              if (props.url === url && props.identity === identity) setFailed(true);
            }}
          />
        );
      }}
    </Show>
  );
}

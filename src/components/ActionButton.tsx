import { splitProps, type JSX } from "solid-js";
import { Button } from "../../packages/ui";
import { Icon } from "./Icon";

/** Preserve the application icon vocabulary around the shared presentation control. */
export function ActionButton(
  props: JSX.ButtonHTMLAttributes<HTMLButtonElement> & { icon?: string; busy?: boolean },
) {
  const [own, rest] = splitProps(props, ["icon", "busy", "class", "children"]);
  return (
    <Button
      {...rest}
      class={`action-button ${own.icon ? "action-button-with-icon" : ""} ${own.class ?? ""}`}
      icon={own.icon ? <Icon name={own.icon} /> : undefined}
      busy={own.busy}
      tone={own.class?.split(/\s+/).includes("primary") ? "primary" : "secondary"}
    >
      {own.children}
    </Button>
  );
}

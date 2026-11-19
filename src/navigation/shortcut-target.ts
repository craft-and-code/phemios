import { shortcutAction, type Shortcuts } from "./shortcuts-policy";

/** Resolve a shortcut without stealing ordinary input or activation keys from the focused control. */
export function shortcutForTarget(
  event: Parameters<typeof shortcutAction>[0] & { isComposing?: boolean },
  bindings: Shortcuts,
  target: Pick<Element, "closest"> | null,
) {
  if (event.isComposing) return;
  const action = shortcutAction(event, bindings, false);
  if ((action === "search" || action === "identify") && (event.metaKey || event.ctrlKey))
    return target?.closest("dialog[open]") ? undefined : action;
  return action && !shortcutTargetIsEditing(event, target) ? action : undefined;
}

/** Focused controls own native activation keys; modified shortcuts remain available on buttons. */
export function shortcutTargetIsEditing(
  event: Pick<KeyboardEvent, "code" | "metaKey" | "ctrlKey">,
  target: Pick<Element, "closest"> | null,
): boolean {
  return (
    !!target &&
    (!!target.closest("input, textarea, select, [contenteditable], dialog[open]") ||
      (!(event.metaKey || event.ctrlKey) &&
        !!target.closest(
          "button, a, summary, [role=button], [role=link], [role=checkbox], [role=switch], [role=radio], [role=tab], [role=slider], [role=combobox]",
        )))
  );
}

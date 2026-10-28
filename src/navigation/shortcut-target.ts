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

import { Show } from "solid-js";
import { t } from "../i18n";
import { isRelationReference, relationsLink } from "../library/relation-browser";

export function RelationsEntry(props: { reference?: string | undefined; compact?: boolean }) {
  return (
    <Show
      when={props.reference && isRelationReference(props.reference) ? props.reference : undefined}
    >
      {(reference) => (
        <a class="metadata-link relations-entry" href={relationsLink(reference())}>
          {t(props.compact ? "Explorer les relations" : "Explorer dans Relations")}
        </a>
      )}
    </Show>
  );
}

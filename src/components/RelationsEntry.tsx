import { Show } from "solid-js";
import { t } from "../i18n";
import { isRelationReference, relationsLink } from "../library/relation-browser";
import { Icon } from "./Icon";
import "../../packages/ui/Button.css";

export function RelationsEntry(props: {
  reference?: string | undefined;
  compact?: boolean;
  buttonStyle?: boolean;
}) {
  return (
    <Show
      when={props.reference && isRelationReference(props.reference) ? props.reference : undefined}
    >
      {(reference) => (
        <a
          class={
            props.buttonStyle
              ? "phemios-button phemios-button-with-icon"
              : "metadata-link relations-entry"
          }
          href={relationsLink(reference())}
        >
          <Show when={props.buttonStyle}>
            <Icon name="graph" />
          </Show>
          <span>{t(props.compact ? "Explorer les relations" : "Explorer dans Relations")}</span>
        </a>
      )}
    </Show>
  );
}

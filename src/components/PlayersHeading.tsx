import type { ParentProps } from "solid-js";
import { t } from "../i18n";

export function PlayersHeading(props: ParentProps) {
  return (
    <header class="sticky-header players-heading">
      <h1 class="page-title">{t("Lecteurs externes")}</h1>
      {props.children}
    </header>
  );
}

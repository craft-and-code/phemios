import { Show, type JSX } from "solid-js";
import { t } from "../i18n";

/** The footer has a heading only while at least one disclosure is available. */
export function ArtistMetadataSection(props: {
  hasNames: boolean;
  hasProvenance: boolean;
  children: JSX.Element;
}) {
  return (
    <Show when={props.hasNames || props.hasProvenance}>
      <section>
        <h2>{t("Métadonnées de l’artiste")}</h2>
        {props.children}
      </section>
    </Show>
  );
}

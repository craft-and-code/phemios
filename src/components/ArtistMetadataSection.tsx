import { createUniqueId, Show, type JSX } from "solid-js";
import { t } from "../i18n";
import { CatalogueDisclosureGroup } from "./CatalogueDisclosure";

/** The footer has a heading only while at least one disclosure is available. */
export function ArtistMetadataSection(props: {
  hasNames: boolean;
  hasProvenance: boolean;
  hasContributions?: boolean;
  children: JSX.Element;
}) {
  const heading = createUniqueId();
  return (
    <Show when={props.hasNames || props.hasContributions || props.hasProvenance}>
      <section class="artist-metadata-section" aria-labelledby={heading}>
        <h2 id={heading}>{t("Métadonnées de l’artiste")}</h2>
        <CatalogueDisclosureGroup>{props.children}</CatalogueDisclosureGroup>
      </section>
    </Show>
  );
}

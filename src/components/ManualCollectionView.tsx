import { IconButton } from "../../packages/ui/IconButton";
import { For, Show, type JSX } from "solid-js";
import { LibraryPickerRow } from "./LibraryPickerRow";
import { StationLogo } from "./StationLogo";
import { Pagination } from "./Pagination";
import { Icon } from "./Icon";
import { Feedback } from "./Feedback";
import { t } from "../i18n";
import type { CollectionMember } from "../library/collection-content";
/** Manual membership presentation; authenticated reads and all catalogue rules stay outside. */
export function ManualCollectionView(props: {
  image?: ((row: CollectionMember) => string | undefined) | undefined;
  musicArtwork?: (row: CollectionMember) => JSX.Element;
  loadLogo?: ((uuid: string) => Promise<ArrayBuffer>) | undefined;
  name: string;
  heading?: boolean;
  members: readonly CollectionMember[];
  total: number;
  offset: number;
  busy: boolean;
  loading: boolean;
  error: string;
  onRemove: (row: CollectionMember) => void;
  onOffset: (value: number) => void;
  onRefresh: () => void;
  onClose: () => void;
  children: JSX.Element;
}) {
  return (
    <section
      class="manual-collection-content"
      aria-label={t("Modifier la collection {0}", props.name)}
    >
      <Show when={props.heading !== false}>
        <header class="section-heading">
          <h2>
            {props.name} <small>{t("Manuelle")}</small>
          </h2>
          <button
            type="button"
            class="icon-button quiet"
            disabled={props.busy}
            aria-label={t("Fermer")}
            onClick={props.onClose}
          >
            <Icon name="close" />
          </button>
        </header>
      </Show>
      <p>
        {t(
          "Ajoutez des artistes, albums, pistes, collections, M3U ou radios. Leur contenu actuel est copié, sans suivre leurs évolutions futures.",
        )}
      </p>
      <div class="manual-collection-layout">
        <div>{props.children}</div>
        <section aria-label={t("Contenu enregistré")}>
          <div class="section-heading">
            <h3>
              {t("Contenu enregistré")} · {props.total}
            </h3>
            <IconButton
              class="icon-button quiet"
              label={t("Actualiser")}
              disabled={props.loading || props.busy}
              onClick={props.onRefresh}
              icon={<Icon name="refresh" />}
            />
          </div>
          <Feedback error persistent message={props.error} />
          <Show when={props.loading}>
            <p role="status">{t("Chargement…")}</p>
          </Show>
          <Show when={!props.loading && props.total === 0 && !props.error}>
            <p>{t("Collection vide. Choisissez son premier album ou sa première piste.")}</p>
          </Show>
          <div class="manual-collection-members">
            <For each={props.members}>
              {(row) => (
                <LibraryPickerRow
                  image={row.radio ? undefined : props.image?.(row)}
                  artwork={
                    row.radio ? (
                      <StationLogo
                        uuid={row.radio.uuid}
                        image={row.radio.image}
                        load={props.loadLogo}
                      />
                    ) : (
                      props.musicArtwork?.(row)
                    )
                  }
                  title={row.title ?? t("Piste indisponible")}
                  detail={row.detail}
                  reason={
                    row.available
                      ? undefined
                      : t(
                          "Référence conservée ; resynchronisez la bibliothèque ou retirez cette piste.",
                        )
                  }
                  icon="disc"
                  action={
                    <button
                      type="button"
                      class="icon-button quiet"
                      disabled={props.busy || props.loading}
                      aria-label={t("Retirer {0} de la collection", row.title ?? row.detail)}
                      onClick={() => props.onRemove(row)}
                    >
                      <Icon name="minus" />
                    </button>
                  }
                />
              )}
            </For>
          </div>
          <Show when={props.total > 50 || props.offset > 0}>
            <Pagination
              offset={props.offset}
              size={50}
              total={props.total}
              count={props.members.length}
              busy={props.busy || props.loading}
              onOffset={props.onOffset}
            />
          </Show>
        </section>
      </div>
    </section>
  );
}

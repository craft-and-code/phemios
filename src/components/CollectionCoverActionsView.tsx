import type { JSX } from "solid-js";
import { t } from "../i18n";
import type { CollectionSummary } from "../library/collection-content";
import { CoverFavouriteButton } from "./CoverFavouriteButton";
import { CoverPlayView } from "./CoverPlayView";
import { ListenLaterButtonView } from "./ListenLaterButtonView";

export type CollectionCoverTarget = Pick<CollectionSummary, "name"> &
  Partial<Pick<CollectionSummary, "id" | "kind" | "revision" | "member_count">> & {
    favourite?: boolean | undefined;
    listen_later?: boolean | undefined;
  };

/** Collections use the same four controls wherever their mosaic is presented. */
export function CollectionCoverActionsView(props: {
  row: CollectionCoverTarget;
  reference: string;
  canMark: boolean;
  canPlay: boolean;
  bookmarkReady?: boolean;
  onPlay: () => Promise<void>;
  onFavourite: (selected: boolean) => Promise<void>;
  onListenLater: () => Promise<void>;
  append: (className: string) => JSX.Element;
}) {
  const unsupported = () => typeof props.row.favourite !== "boolean";
  const cannotBookmark = () => typeof props.row.listen_later !== "boolean";
  const updateHint = () => t("Mettez à jour Aède pour les actions sur les collections.");
  return (
    <>
      <ListenLaterButtonView
        title={props.row.name}
        selected={props.row.listen_later === true}
        disabled={!props.canMark || props.bookmarkReady === false || cannotBookmark()}
        hint={
          unsupported()
            ? updateHint()
            : cannotBookmark()
              ? t(
                  "À écouter plus tard nécessite de 1 à 256 entrées après regroupement des albums et exclusion des pistes bannies.",
                )
              : undefined
        }
        onToggle={props.onListenLater}
      />
      <CoverPlayView
        reference={props.reference}
        title={props.row.name}
        disabled={!props.canPlay}
        onPlay={props.onPlay}
      />
      {props.append("cover-play play-action cover-queue-append")}
      <CoverFavouriteButton
        title={props.row.name}
        selected={props.row.favourite === true}
        disabled={!props.canMark || unsupported()}
        hint={unsupported() ? updateHint() : undefined}
        onToggle={props.onFavourite}
      />
    </>
  );
}

import { createMemo, onCleanup } from "solid-js";
import { t } from "../i18n";
import { saveCollectionFavourite } from "../library/collection-card-actions";
import { readCollectionPlayback } from "../library/collection-playback";
import { useLibrary } from "../library/context";
import { QueueAppend } from "./QueueAppend";
import {
  CollectionCoverActionsView,
  type CollectionCoverTarget,
} from "./CollectionCoverActionsView";

/** Both transport actions resolve the complete private collection on the captured source. */
export function CollectionCoverActions(props: {
  row: CollectionCoverTarget;
  onChanged: () => void;
  onFeedback: (message: string, error: boolean) => void;
}) {
  const library = useLibrary();
  const scope = createMemo(() => ({
    owner: library.session(),
    source: library.source(),
    policy: library.parental.viewScope(),
  }));
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const reference = () => `track:@phemios/${scope().source}/queue`;
  const empty = () => props.row.kind === "manual" && props.row.member_count === 0;
  const canPlay = () => !empty() && library.player.canStart(reference()) && !library.player.busy();
  const canMark = () =>
    !!props.row.id && ["user", "admin"].includes(scope().owner?.account.role ?? "");
  const canBookmark = () => {
    const { owner, source } = scope();
    return !!owner && !!library.listenLater?.canSetCollection(source, owner);
  };
  function selection() {
    const held = scope();
    const { id, name } = props.row;
    const epoch = library.trackSources().find((entry) => entry.source === held.source)?.scannedAt;
    const current = () => alive && scope() === held;
    async function load(admitted: () => boolean) {
      if (!held.owner || !current() || !admitted()) return;
      return readCollectionPlayback(
        id ? { id } : name,
        held.source,
        held.owner,
        library.albums(),
        epoch,
        () => current() && admitted(),
      );
    }
    return { held, current, load };
  }
  async function play() {
    if (!canPlay()) return;
    const { held, current, load } = selection();
    props.onFeedback("", false);
    try {
      await library.player.readSelection(load, held.source);
    } catch (failure) {
      if (current())
        props.onFeedback(
          failure instanceof Error ? failure.message : t("Lecture indisponible."),
          true,
        );
    }
  }
  async function mark(kind: "favourite" | "listen-later", selected: boolean) {
    const held = scope();
    const { id, revision } = props.row;
    const current = () => alive && scope() === held;
    if (!held.owner || !id || !canMark()) return;
    props.onFeedback("", false);
    try {
      if (kind === "favourite")
        await saveCollectionFavourite(id, selected, held.source, held.owner);
      else {
        if (!revision || !canBookmark()) return;
        const saved = await library.listenLater?.setCollection(
          held.source,
          held.owner,
          { collection_id: id, revision, selected },
          (error) => {
            if (current()) props.onFeedback(error, true);
          },
        );
        if (!saved) return;
      }
      if (current()) props.onChanged();
    } catch (failure) {
      if (current())
        props.onFeedback(failure instanceof Error ? failure.message : String(failure), true);
    }
  }
  return (
    <CollectionCoverActionsView
      row={props.row}
      reference={reference()}
      canMark={canMark()}
      bookmarkReady={canBookmark()}
      canPlay={canPlay()}
      onPlay={play}
      onFavourite={(selected) => mark("favourite", selected)}
      onListenLater={() => mark("listen-later", props.row.listen_later !== true)}
      append={(className) => (
        <QueueAppend
          reference={reference()}
          title={props.row.name}
          class={className}
          disabled={empty()}
          load={(current) => selection().load(current)}
          onAdded={(count) =>
            props.onFeedback(t("{0} élément(s) ajouté(s) à la file de lecture.", count), false)
          }
        />
      )}
    />
  );
}

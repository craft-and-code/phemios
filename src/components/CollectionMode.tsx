import { createEffect, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import {
  collectionSummary,
  editCollectionContent,
  type CollectionSummary,
} from "../library/collection-content";
import { CollectionModeView } from "./CollectionModeView";
import { ManualCollectionDialog } from "./ManualCollectionDialog";
/** Owner/session adapter over the same server operations used by every collection presentation. */
export function CollectionMode(props: {
  row: {
    name: string;
    id?: string;
    expression: string;
    kind?: "smart" | "manual";
    revision?: string;
    member_count?: number;
    can_restore_rule?: boolean;
  };
  onChanged: () => void;
}) {
  const library = useLibrary();
  const [updated, setUpdated] = createSignal<CollectionSummary>(),
    [editing, setEditing] = createSignal(false),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  const row = () => updated() ?? props.row;
  const source = library.source(),
    owner = library.session();
  const current = () => alive && source === library.source() && owner === library.session();
  const writable = () =>
    current() && !!owner && owner.account.role !== "auditor" && !!row().kind && !!row().revision;
  createEffect(() => {
    if (!current()) {
      setEditing(false);
      setError("");
    }
  });
  async function mode(action: "freeze" | "automatic") {
    if (!writable() || !owner || busy()) return;
    setBusy(true);
    setError("");
    try {
      const result = await editCollectionContent(
        collectionSummary(row()),
        action,
        [],
        source,
        owner,
        current,
      );
      if (current() && result) {
        setUpdated(result);
        props.onChanged();
      }
    } catch (failure) {
      if (current()) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (current()) setBusy(false);
    }
  }
  return (
    <>
      <CollectionModeView
        name={row().name}
        kind={row().kind ?? "smart"}
        count={row().member_count}
        canRestore={row().can_restore_rule ?? false}
        disabled={!writable()}
        busy={busy()}
        error={error()}
        onFreeze={() => void mode("freeze")}
        onRestore={() => void mode("automatic")}
        onEdit={() => {
          try {
            collectionSummary(row());
            if (writable()) setEditing(true);
          } catch (failure) {
            setError(failure instanceof Error ? failure.message : String(failure));
          }
        }}
      />
      <Show when={editing() && writable() && owner}>
        {(_owner) => (
          <ManualCollectionDialog
            row={collectionSummary(row())}
            source={source}
            owner={owner!}
            current={current}
            onChanged={setUpdated}
            onClose={() => {
              setEditing(false);
              props.onChanged();
            }}
          />
        )}
      </Show>
    </>
  );
}

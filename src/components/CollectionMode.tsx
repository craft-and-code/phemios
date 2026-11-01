import { t } from "../i18n";
import { createEffect, createSignal, onCleanup } from "solid-js";
import { useLibrary } from "../library/context";
import {
  collectionSummary,
  editCollectionContent,
  type CollectionSummary,
} from "../library/collection-content";
import { CollectionModeView } from "./CollectionModeView";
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
  onEdit: () => void;
}) {
  const library = useLibrary();
  const [updated, setUpdated] = createSignal<CollectionSummary>(),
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
        disabledReason={
          !row().kind || !row().revision
            ? t(
                "Le moteur Aède actif doit être mis à jour puis redémarré pour gérer le contenu et les règles des collections.",
              )
            : undefined
        }
        busy={busy()}
        error={error()}
        onFreeze={() => void mode("freeze")}
        onRestore={() => void mode("automatic")}
        onEdit={() => {
          try {
            collectionSummary(row());
            if (writable()) props.onEdit();
          } catch (failure) {
            setError(failure instanceof Error ? failure.message : String(failure));
          }
        }}
      />
    </>
  );
}

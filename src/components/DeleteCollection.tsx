import { createEffect, createSignal, onCleanup } from "solid-js";
import { useLibrary } from "../library/context";
import { deleteSavedCollection } from "../library/collection-save";
import { DeleteCollectionView } from "./DeleteCollectionView";
/** Confirmation removes a saved rule only, never its albums or source files. */
export function DeleteCollection(props: {
  id?: string | undefined;
  name: string;
  onDeleted: () => void;
}) {
  const library = useLibrary(),
    [confirm, setConfirm] = createSignal(false),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  createEffect(() => {
    void library.session();
    void library.source();
    setConfirm(false);
    setError("");
  });
  const writable = () => !!library.session() && library.session()?.account.role !== "auditor";
  async function remove() {
    const session = library.session(),
      name = props.name,
      id = props.id,
      source = library.source();
    const current = () =>
      alive &&
      session === library.session() &&
      source === library.source() &&
      name === props.name &&
      id === props.id;
    if (!session || !writable() || busy()) return;
    setBusy(true);
    setError("");
    try {
      if (await deleteSavedCollection(name, source, current, id, session)) {
        setConfirm(false);
        props.onDeleted();
      }
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      setBusy(false);
    }
  }
  return (
    <DeleteCollectionView
      name={props.name}
      disabled={!writable()}
      confirming={confirm()}
      busy={busy()}
      error={error()}
      onOpen={() => {
        setError("");
        setConfirm(true);
      }}
      onCancel={() => {
        if (!busy()) setConfirm(false);
      }}
      onConfirm={() => void remove()}
    />
  );
}

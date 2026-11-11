import { createEffect, createMemo, createSignal, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createCatalogDetail } from "../library/catalog-detail";
import {
  editionChoices,
  readPreferredEdition,
  savePreferredEdition,
} from "../library/preferred-edition";
import { PreferredEditionView } from "./PreferredEditionView";
import { Feedback } from "./Feedback";
/** The preference is private to this exact login/source and never mutates displayed album facts. */
export function AlbumPreferredEdition(props: { reference: string }) {
  const library = useLibrary();
  const scope = createMemo(() => ({
    reference: props.reference,
    owner: library.sessionFor(props.reference),
  }));
  const read = createCatalogDetail(
    () => props.reference,
    () => scope().owner,
    readPreferredEdition,
  );
  const [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  createEffect(() => {
    scope();
    setPending(false);
    setError("");
  });
  async function choose(value: string) {
    const held = scope();
    if (!held.owner || pending()) return;
    setPending(true);
    setError("");
    try {
      await savePreferredEdition(held.reference, value || null, held.owner);
      if (alive && scope() === held) await read.refetchAfterWrite();
    } catch (failure) {
      if (alive && scope() === held) setError(String(failure));
    } finally {
      if (alive && scope() === held) setPending(false);
    }
  }
  return (
    <>
      <Show when={read.current()?.items && read.current()!.items.length > 1}>
        <PreferredEditionView
          value={read.current()?.preferred ?? ""}
          conflict={read.current()?.conflict ?? false}
          options={editionChoices(read.current()!)}
          disabled={pending() || !["user", "admin"].includes(scope().owner?.account.role ?? "")}
          onChange={(value) => void choose(value)}
        />
      </Show>
      <Feedback error persistent message={error() || read.error()} />
    </>
  );
}

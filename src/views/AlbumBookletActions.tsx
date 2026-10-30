import { createEffect, createSignal, onCleanup, on } from "solid-js";
import { t } from "../i18n";
import { albumBooklets, type AlbumBooklet } from "../library/album-booklets";
import { createCatalogDetail } from "../library/catalog-detail";
import { useLibrary } from "../library/context";
import { isNative, openAlbumBooklet } from "../platform/desktop";
import { AlbumBooklets } from "../components/AlbumBooklets";
/** Bind listing and opening to one live album/account generation, including logout during a download. */
export function AlbumBookletActions(props: { reference: string }) {
  const library = useLibrary();
  const read = createCatalogDetail(
    () => (isNative() && !library.demo ? props.reference : false),
    () => library.sessionFor(props.reference),
    (reference, owner, admission) =>
      albumBooklets(reference, { owner, current: admission.current }),
  );
  const [busy, setBusy] = createSignal(""),
    [error, setError] = createSignal("");
  let operation = 0;
  createEffect(
    on([() => props.reference, () => library.sessionFor(props.reference)], () => {
      operation++;
      setBusy("");
      setError("");
    }),
  );
  onCleanup(() => {
    operation++;
  });
  async function open(item: AlbumBooklet) {
    const reference = props.reference,
      owner = library.sessionFor(reference);
    if (!owner || busy()) return;
    const token = ++operation;
    setBusy(item.id);
    setError("");
    const current = () =>
      operation === token &&
      reference === props.reference &&
      owner === library.sessionFor(reference);
    try {
      await openAlbumBooklet(reference, item.id, owner);
    } catch (reason) {
      if (current())
        setError(reason instanceof Error ? reason.message : t("Ouverture du livret impossible."));
    } finally {
      if (current()) setBusy("");
    }
  }
  return (
    <AlbumBooklets
      items={read.current() ?? []}
      busy={busy()}
      error={error() || read.error()}
      onOpen={(item) => void open(item)}
      onRetry={() => {
        setError("");
        void read.refetch();
      }}
    />
  );
}

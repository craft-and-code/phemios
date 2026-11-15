import { createEffect, createSignal, onCleanup, untrack } from "solid-js";
import { t } from "../../i18n";
import type { FolderContent, FolderEntry, FolderProvider } from "./model";
import { previewFormat } from "./preview-format";

/** Content is inert text or a host-owned image URL; retiring a view aborts and releases it. */
export function canPreview(entry: FolderEntry) {
  return (
    entry.readable !== false &&
    entry.kind !== "link" &&
    entry.kind !== "directory" &&
    previewFormat(entry.name) !== undefined
  );
}
/** Both view sizes share the same selection, request and object URL lifetime. */
export function createFolderContent(
  entry: () => FolderEntry | undefined,
  provider: () => FolderProvider,
  scope: () => unknown,
  refreshVersion: () => number,
) {
  const [content, setContent] = createSignal<FolderContent>(),
    [error, setError] = createSignal(""),
    [loading, setLoading] = createSignal(false);
  createEffect(() => {
    const selected = entry(),
      host = provider();
    scope();
    refreshVersion();
    setContent(undefined);
    setError("");
    if (!selected || !host.preview || !canPreview(selected)) {
      setLoading(false);
      return;
    }
    const controller = new AbortController();
    let held: FolderContent | undefined;
    setLoading(true);
    void (async () => {
      try {
        held = await untrack(() => host.preview!(selected, controller.signal));
        if (controller.signal.aborted) {
          held.dispose?.();
          return;
        }
        setContent(held);
      } catch (failure) {
        if (!controller.signal.aborted)
          setError(failure instanceof Error ? failure.message : String(failure));
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    onCleanup(() => {
      controller.abort();
      held?.dispose?.();
    });
  });
  return {
    content,
    error,
    loading,
    imageError(value: FolderContent) {
      if (content() === value) setError(t("Image illisible."));
    },
  };
}

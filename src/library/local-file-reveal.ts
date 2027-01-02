import { createMemo, createSignal, onCleanup, type Accessor } from "solid-js";
import { t } from "../i18n";
import { isNative, libraryFolderAction, requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { useLibrary } from "./context";
import { createDiagnosticRead } from "./diagnostic-read";
import { localFileTarget, revealFile } from "./file-location";

/** Share one session-bound native file action between the track page and reports. */
export function createLocalFileReveal(reference: Accessor<string | null | undefined>) {
  const library = useLibrary();
  const target = createMemo(() => {
    const ref = reference();
    if (ref && isNative() && !library.accountChanging())
      return localFileTarget(ref, library.sessionFor(ref));
  });
  const capability = createDiagnosticRead(
    () => target() ?? false,
    async ({ owner }) =>
      (await sourceCapabilities("local", owner)).includes("library_track_location_v1"),
  );
  type Target = NonNullable<ReturnType<typeof target>>;
  const [active, setActive] = createSignal<Target>();
  const [failure, setFailure] = createSignal<{ target: Target; message: string }>();
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });

  async function reveal() {
    const held = target();
    if (!held || !capability.current() || active() === held) return;
    const current = () => !disposed && target() === held;
    setActive(held);
    setFailure(undefined);
    try {
      await revealFile(held.reference, {
        read: (path, query) => requestAede(path, query, "GET", null, "local", held.owner),
        reveal: (id) => libraryFolderAction(id, "reveal-file", "local", held.owner),
        current,
      });
    } catch (error) {
      if (current())
        setFailure({
          target: held,
          message: t(error instanceof Error ? error.message : String(error)),
        });
    } finally {
      if (!disposed && active() === held) setActive(undefined);
    }
  }

  return {
    available: () => capability.current() === true,
    busy: () => active() !== undefined && active() === target(),
    error: () => (failure()?.target === target() ? (failure()?.message ?? "") : ""),
    dismissError: () => setFailure(undefined),
    reveal: () => void reveal(),
  };
}

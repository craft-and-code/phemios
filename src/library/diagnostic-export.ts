import { createSignal, onCleanup } from "solid-js";
/** Retire late dialog replies and serialize export/clear for the mounted settings page. */
export function createDiagnosticExport(actions: {
  export: () => Promise<boolean>;
  clear: () => Promise<void>;
  copy?: () => Promise<void>;
}) {
  const [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal(""),
    [result, setResult] = createSignal<"saved" | "cleared" | "copied" | "">("");
  const [action, setAction] = createSignal<"export" | "clear" | "copy" | "">("");
  let active = true;
  onCleanup(() => {
    active = false;
  });
  async function run(kind: "export" | "clear" | "copy") {
    if (!active || busy() || (kind === "copy" && !actions.copy)) return;
    setBusy(true);
    setAction(kind);
    setError("");
    setResult("");
    try {
      const saved =
        kind === "clear"
          ? (await actions.clear(), true)
          : kind === "copy"
            ? (await actions.copy?.(), true)
            : await actions.export();
      if (active && saved)
        setResult(kind === "clear" ? "cleared" : kind === "copy" ? "copied" : "saved");
    } catch (failure) {
      if (active) setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      if (active) {
        setBusy(false);
        setAction("");
      }
    }
  }
  return {
    busy,
    action,
    error,
    result,
    export: () => run("export"),
    clear: () => run("clear"),
    copy: () => run("copy"),
  };
}

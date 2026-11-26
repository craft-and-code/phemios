import { createEffect, createSignal, onCleanup } from "solid-js";
import { t } from "../i18n";
/** One related document retains the public player; closing it stops only its owned MTV session. */
export function createMtvWindow(options: {
  identity: () => unknown;
  onClose: () => void;
  host?:
    | {
        prepare: () => Promise<void>;
        close: (key: string) => Promise<void>;
        focus: (key: string) => Promise<void>;
      }
    | undefined;
}) {
  const [target, setTarget] = createSignal<Window>(),
    [busy, setBusy] = createSignal(false),
    [error, setError] = createSignal("");
  let held: Window | undefined,
    key = "",
    revision = 0,
    timer: ReturnType<typeof setInterval> | undefined;
  async function close(retainSession = false) {
    revision++;
    const previous = held,
      ticket = key;
    held = undefined;
    key = "";
    clearInterval(timer);
    timer = undefined;
    setTarget(undefined);
    setBusy(false);
    if (!retainSession) options.onClose();
    if (previous && !previous.closed) previous.close();
    if (ticket) await options.host?.close(ticket);
  }
  createEffect(() => {
    options.identity();
    void close().catch((failure) => setError(String(failure)));
  });
  const shutdown = () => {
    void close().catch(console.error);
  };
  window.addEventListener("pagehide", shutdown);
  onCleanup(() => {
    window.removeEventListener("pagehide", shutdown);
    shutdown();
  });
  async function open() {
    if (held && !held.closed) {
      try {
        if (options.host) await options.host.focus(key);
        else held.focus();
        return true;
      } catch (failure) {
        setError(String(failure));
        return false;
      }
    }
    if (busy()) return false;
    const generation = ++revision;
    setBusy(true);
    setError("");
    try {
      await options.host?.prepare();
      if (generation !== revision) return false;
      key = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      const url = `about:blank#phemios-mtv-${key}`;
      const popup = window.open(url, `phemios-mtv-${key}`, "popup,width=960,height=640");
      if (!popup) throw Error(t("Impossible d’ouvrir la fenêtre MTV."));
      held = popup;
      await new Promise<void>((resolve, reject) => {
        const deadline = performance.now() + 5000;
        const check = () => {
          if (generation !== revision || popup.closed) {
            reject(Error(t("La fenêtre MTV a été fermée.")));
            return;
          }
          if (popup.document.URL === url && popup.document.readyState === "complete") {
            resolve();
            return;
          }
          if (performance.now() >= deadline) {
            reject(Error(t("La fenêtre MTV n’a pas pu démarrer.")));
            return;
          }
          window.setTimeout(check, 25);
        };
        check();
      });
      if (generation !== revision) return false;
      setTarget(popup);
      timer = setInterval(() => {
        if (popup.closed) void close().catch((failure) => setError(String(failure)));
      }, 250);
      return true;
    } catch (failure) {
      if (generation === revision) {
        await close();
        setError(String(failure));
      }
      return false;
    } finally {
      if (generation === revision) setBusy(false);
    }
  }
  return { target, busy, error, open, close };
}

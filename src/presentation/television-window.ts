import { createSignal, onCleanup } from "solid-js";
import { closeTelevisionView, getRuntimeInfo } from "../platform/desktop";
import { t } from "../i18n";
/** An exact related window owns the read-only Playback document, without another player. */
export function createTelevisionWindow() {
  const [target, setTarget] = createSignal<Window>();
  let revision = 0;
  let held: Window | undefined, key: string | undefined, prepared: (() => void) | undefined;
  const close = async () => {
    revision++;
    const previous = held,
      ticket = key;
    held = undefined;
    key = undefined;
    setTarget(undefined);
    prepared?.();
    prepared = undefined;
    if (previous && !previous.closed) previous.close();
    if (ticket) await closeTelevisionView(ticket);
  };
  onCleanup(() => {
    void close().catch(console.error);
  });
  return {
    target,
    id: () => key,
    close,
    ready: () => {
      prepared?.();
      prepared = undefined;
    },
    async open() {
      // Capture this attempt before awaiting retirement: a newer close/open must win.
      const closing = close(),
        generation = revision;
      await closing;
      if (generation !== revision) throw Error(t("L’affichage TV a été fermé."));
      const capabilities = (await getRuntimeInfo()).capabilities ?? [];
      if (!capabilities.includes("macos_presentation_independent_v1"))
        throw Error(
          t(
            capabilities.includes("macos_presentation_modes_v1")
              ? "L’affichage TV indépendant nécessite macOS 14.2 ou ultérieur."
              : "Mettez à jour Phémios pour choisir le contenu AirPlay.",
          ),
        );
      if (generation !== revision) throw Error(t("L’affichage TV a été fermé."));
      const ticket = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
        byte.toString(16).padStart(2, "0"),
      ).join("");
      const url = `about:blank#phemios-television-${ticket}`;
      const popup = window.open(url, `phemios-television-${ticket}`, "popup,width=1280,height=720");
      if (!popup) throw Error(t("Impossible d’ouvrir l’affichage TV de la vue Lecture."));
      held = popup;
      key = ticket;
      try {
        // WebKit first returns an initial blank document, then navigates it. Mount only in
        // the requested final document, otherwise navigation discards the live Portal.
        await new Promise<void>((resolve, reject) => {
          const deadline = performance.now() + 5000;
          const check = () => {
            if (held !== popup || popup.closed) {
              reject(Error(t("L’affichage TV a été fermé.")));
              return;
            }
            if (popup.document.URL === url && popup.document.readyState === "complete") {
              resolve();
              return;
            }
            if (performance.now() >= deadline) {
              reject(Error(t("L’affichage TV n’a pas pu démarrer.")));
              return;
            }
            window.setTimeout(check, 25);
          };
          check();
        });
        await new Promise<void>((resolve, reject) => {
          const timeout = window.setTimeout(
            () => reject(Error(t("L’affichage TV n’a pas pu démarrer."))),
            5000,
          );
          prepared = () => {
            window.clearTimeout(timeout);
            resolve();
          };
          setTarget(popup);
        });
        if (held !== popup || popup.closed) throw Error(t("L’affichage TV a été fermé."));
      } catch (error) {
        if (key === ticket) await close();
        throw error;
      }
    },
  };
}

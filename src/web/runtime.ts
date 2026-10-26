import { isTauri } from "@tauri-apps/api/core";
/** Explicit Web build only; desktop and ordinary browser previews retain their existing bridge. */
export const webEnabled = () => import.meta.env.VITE_PHEMIOS_WEB === "true" && !isTauri();
/** Public static hosting never accepts personal credentials or an inherited personal-mode setting. */
export const publicWebDemo = () => import.meta.env.VITE_PHEMIOS_PUBLIC_DEMO === "true";
export function assertPersonalWeb() {
  if (publicWebDemo())
    throw new Error(
      "La démonstration publique n’ouvre pas de session Aède. Hébergez Phémios Web avec votre serveur pour utiliser votre bibliothèque.",
    );
}
export function webMode(): "demo" | "personal" {
  if (publicWebDemo()) return "demo";
  return localStorage.getItem("phemios.web.mode.v1") === "personal" ? "personal" : "demo";
}
/** Native hardware/provider secrets stay unavailable. Other domain views reuse a connected Aède.
 * The public catalogue has no invented analyses, moods, history or server administration.
 */
export const webUnavailable = new Set([
  "cd",
  "concerts",
  ...(webEnabled() && webMode() === "demo"
    ? ["moods", "collections", "history", "doctor", "achievements", "relations"]
    : []),
]);

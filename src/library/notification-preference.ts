import { createSignal } from "solid-js";
import { t } from "../i18n";

export const notificationToastKey = "phemios.notification-toasts.v1";

/**
 * Device-wide choice between every notification and errors only. An unreadable value is
 * reported and retained; a failed write keeps the acknowledged choice.
 */
export function createConfirmationToasts(storage: Pick<Storage, "getItem" | "setItem">) {
  const [enabled, setEnabled] = createSignal(true);
  const [error, setError] = createSignal("");
  try {
    const saved = storage.getItem(notificationToastKey);
    if (saved !== null && saved !== "all" && saved !== "errors") throw Error("Invalid choice");
    setEnabled(saved !== "errors");
  } catch {
    setError(t("Le choix d’affichage des notifications n’a pas pu être lu."));
  }
  return {
    enabled,
    error,
    choose(value: boolean) {
      try {
        storage.setItem(notificationToastKey, value ? "all" : "errors");
        setEnabled(value);
        setError("");
      } catch {
        setError(t("Le choix d’affichage des notifications n’a pas pu être enregistré."));
      }
    },
  };
}

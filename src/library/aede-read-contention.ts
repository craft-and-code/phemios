import { t } from "../i18n";
import { errorMessage } from "./aede-availability";

const transientRead = [
  "Aède est occupé. Réessayez dans quelques instants.",
  "Aède prépare d’autres demandes. Patientez un instant puis réessayez.",
  "Les données ont changé ou sont occupées. Réessayez.",
];

/** Give read-only requests one owner-bound retry after short storage contention. */
export async function afterAedeReadContention<T>(read: () => Promise<T>, current: () => boolean) {
  try {
    return await read();
  } catch (failure) {
    if (!current()) return;
    const message = errorMessage(failure);
    if (!transientRead.some((key) => message === key || message === t(key))) throw failure;
    await new Promise<void>((resolve) => setTimeout(resolve, 1000));
    return current() ? read() : undefined;
  }
}

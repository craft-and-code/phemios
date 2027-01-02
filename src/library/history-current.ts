import { t } from "../i18n";
import type { AccountSession } from "./server";
/** Current output is a separate ephemeral row, never a confirmed listen or an extra history write. */
export function currentHistoryListen<Item>(input: {
  item: Item | undefined;
  owner: AccountSession | undefined;
  session: AccountSession | undefined;
  status: string;
}) {
  return input.item &&
    input.session &&
    input.owner === input.session &&
    historyIsAudibleOrPaused(input.status)
    ? input.item
    : undefined;
}

/** Only an audible or paused transport owns the current history card. */
export function historyIsAudibleOrPaused(status: string) {
  return status === "playing" || status === "paused";
}

/** A paused source keeps its card, so the label must not claim that it is still being heard. */
export function historyCardLabel(paused: boolean) {
  return t(paused ? "En pause" : "Écoute en cours");
}

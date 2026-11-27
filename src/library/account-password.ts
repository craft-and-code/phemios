import type { useLibrary } from "./context";
import type { SourceId } from "./sources";
import type { AccountSession } from "./server";
type SessionChange = {
  session: () => AccountSession | undefined;
  change: (owner: AccountSession) => Promise<unknown>;
  disconnect: () => Promise<void>;
};
/** A password change and its follow-up logout belong to the exact captured source login. */
export async function changePasswordForSession(options: SessionChange): Promise<boolean> {
  const owner = options.session();
  if (!owner) return false;
  return changeAccountForSession({ ...options, targetOwner: owner.account.id });
}
/** Retire the active credential after a self-edit; other targets and replacement logins stay independent. */
export async function changeAccountForSession(
  options: SessionChange & { targetOwner: string },
): Promise<boolean> {
  const owner = options.session();
  if (!owner) return false;
  await options.change(owner);
  if (options.session() !== owner) return false;
  if (options.targetOwner === owner.account.id) await options.disconnect();
  return true;
}

/** Capture the affected authority while keeping its login observable until completion. */
export function accountSessionForSource(
  library: Pick<
    ReturnType<typeof useLibrary>,
    "localSession" | "serverSession" | "disableLocal" | "disconnect"
  >,
  source: SourceId,
): Pick<SessionChange, "session" | "disconnect"> {
  return {
    session: () => (source === "local" ? library.localSession() : library.serverSession()),
    disconnect: source === "local" ? library.disableLocal : library.disconnect,
  };
}

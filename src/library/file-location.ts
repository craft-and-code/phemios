import { t } from "../i18n";
import type { AccountSession } from "./server";
import { referenceSource } from "./sources";

/** Hold the local track and its exact native session for the reveal request. */
export function localFileTarget(
  reference: string | null | undefined,
  owner: AccountSession | undefined,
) {
  if (
    reference &&
    referenceSource(reference) === "local" &&
    owner?.nativeSession &&
    !owner.account.parental_enabled &&
    (owner.account.role === "admin" || owner.account.role === "user")
  )
    return { reference, owner };
}

/** Select a catalogue file in the system browser. Aède names it by an opaque selector; no path is sent. */
export async function revealFile(
  reference: string,
  host: {
    read: (path: string, query: Record<string, string>) => Promise<unknown>;
    reveal: (id: string) => Promise<void>;
    current: () => boolean;
  },
): Promise<void> {
  if (!host.current()) return;
  const location = (await host.read("/api/me/v1/folders", { ref: reference })) as {
    id?: unknown;
    directory?: unknown;
  } | null;
  if (!host.current()) return;
  if (
    location?.directory !== false ||
    typeof location.id !== "string" ||
    location.id.length > 8192 ||
    !/^folder-[a-f0-9]{32}\.(?:[a-f0-9]{2})+$/.test(location.id)
  )
    throw new Error(t("Réponse de dossier incohérente."));
  await host.reveal(location.id);
}

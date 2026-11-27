import { t } from "../i18n";
import { sourceCapabilities } from "./album-visibility";
import { requestAede } from "../platform/desktop";
import type { Account } from "./account-list";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
/** Keep account edits and session revocation on the administrator's captured authority and stable target. */
export function patchAccount(
  target: Account,
  body: Record<string, unknown>,
  source: SourceId,
  owner: AccountSession,
) {
  return requestAede(
    `/api/admin/v1/accounts/${encodeURIComponent(target.username)}`,
    {},
    "PATCH",
    { ...body, expected_owner: target.id },
    source,
    owner,
  );
}
/** Require owner-confirmed revocation support; never fall back to a mutable login name. */
export async function revokeAccountSessions(
  target: Account,
  source: SourceId,
  owner: AccountSession,
) {
  if (!(await sourceCapabilities(source, owner)).includes("account_revocation_v1"))
    throw Error(t("Mettez à jour puis redémarrez Aède pour révoquer les sessions de ce compte."));
  return requestAede(
    `/api/admin/v1/accounts/${encodeURIComponent(target.username)}/sessions`,
    {},
    "DELETE",
    { expected_owner: target.id },
    source,
    owner,
  );
}

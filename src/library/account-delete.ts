import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { managedLocalAccount, type Account } from "./account-list";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";

/** Delete only the confirmed stable owner on the captured authority and process login. */
export async function deleteAccount(
  target: Account,
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
): Promise<boolean> {
  if (!current()) return false;
  if (
    owner.account.role !== "admin" ||
    managedLocalAccount(target, source) ||
    target.id === owner.account.id ||
    (target.parental_locked_by && target.parental_locked_by !== owner.account.id)
  )
    throw Error(t("Ce compte ne peut pas être supprimé depuis cette session."));
  const capabilities = await sourceCapabilities(source, owner);
  if (!current()) return false;
  if (!capabilities.includes("account_deletion_v1"))
    throw Error(t("Mettez à jour puis redémarrez Aède pour supprimer un compte."));
  await requestAede(
    `/api/admin/v1/accounts/${encodeURIComponent(target.username)}`,
    {},
    "DELETE",
    { expected_owner: target.id },
    source,
    owner,
  );
  return current();
}

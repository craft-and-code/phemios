import { t } from "../i18n";
import { requestAede } from "../platform/desktop";
import { sourceCapabilities } from "./album-visibility";
import { managedLocalAccount, type Account } from "./account-list";
import { parseParentalPolicySnapshot } from "./parental-controls";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";

/** One confirmed role/reset write retains the exact authority, stable target and policy revision. */
export async function promoteAccount(
  target: Account,
  source: SourceId,
  owner: AccountSession,
  current: () => boolean,
): Promise<boolean> {
  if (!current()) return false;
  if (
    owner.account.role !== "admin" ||
    target.role === "admin" ||
    managedLocalAccount(target, source) ||
    (target.parental_locked_by && target.parental_locked_by !== owner.account.id)
  )
    throw Error(t("Ce compte ne peut pas être promu depuis cette session."));
  const capabilities = await sourceCapabilities(source, owner);
  if (!current()) return false;
  if (!capabilities.includes("account_promotion_v1"))
    throw Error(
      t("Mettez à jour puis redémarrez Aède pour promouvoir un compte et lever ses restrictions."),
    );
  const policy = parseParentalPolicySnapshot(
    await requestAede(
      `/api/admin/v1/accounts/${encodeURIComponent(target.username)}/parental`,
      {},
      "GET",
      null,
      source,
      owner,
    ),
    target.id,
  );
  if (!current()) return false;
  if (policy.locked_by && policy.locked_by !== owner.account.id)
    throw Error(t("Ce compte est verrouillé par un autre administrateur."));
  const result = await requestAede<{ id?: unknown; role?: unknown; parental_enabled?: unknown }>(
    `/api/admin/v1/accounts/${encodeURIComponent(target.username)}`,
    {},
    "PATCH",
    {
      expected_owner: target.id,
      role: "admin",
      clear_parental: true,
      expected_parental_revision: policy.revision,
    },
    source,
    owner,
  );
  if (!current()) return false;
  if (result?.id !== target.id || result.role !== "admin" || result.parental_enabled !== false)
    throw Error(t("La promotion du compte n’a pas pu être confirmée. Actualisez les comptes."));
  return true;
}

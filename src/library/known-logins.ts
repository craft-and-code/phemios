import { readLoginPreference } from "./login-preference";
import type { SourceId } from "./sources";
import { t } from "../i18n";
export type KnownLogin = { source: SourceId; server: string; username: string };
type Store = Pick<Storage, "getItem" | "setItem">;
const key = "phemios.known-logins.v1";
export function loginKey(row: KnownLogin) {
  return JSON.stringify([
    row.source,
    row.source === "local" ? "local" : row.server,
    row.username.toLowerCase(),
  ]);
}
function valid(row: KnownLogin) {
  if (
    !row ||
    !["local", "server"].includes(row.source) ||
    typeof row.username !== "string" ||
    !row.username.trim() ||
    row.username.length > 128 ||
    Array.from(row.username).some(
      (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127,
    ) ||
    typeof row.server !== "string" ||
    row.server.length > 1024 ||
    Object.keys(row).some((key) => !["source", "server", "username"].includes(key))
  )
    return false;
  if (row.source === "local")
    return row.server === "local" && row.username.toLowerCase() !== "phemios-local";
  try {
    const url = new URL(row.server);
    return (
      ["https:", "http:"].includes(url.protocol) &&
      !url.username &&
      !url.password &&
      url.pathname === "/" &&
      !url.hash &&
      !url.search
    );
  } catch {
    return false;
  }
}
/** Device-local labels only. No password, token, avatar or private library data is retained. */
export function readKnownLogins(store: Store): KnownLogin[] {
  const raw = store.getItem(key);
  if (raw === null) {
    const old = readLoginPreference(store);
    return old ? [{ source: "server", ...old }] : [];
  }
  if (raw.length > 32768) throw Error(t("Liste des comptes mémorisés illisible."));
  const value = JSON.parse(raw) as { version: number; items: KnownLogin[] };
  if (
    !value ||
    value.version !== 1 ||
    !Array.isArray(value.items) ||
    value.items.length > 20 ||
    !value.items.every(valid)
  )
    throw Error(t("Liste des comptes mémorisés illisible."));
  // Older locale-sensitive keys could retain case variants of the same ASCII login.
  // Project the newest label once; reading never rewrites the retained bytes.
  const unique = new Map<string, KnownLogin>();
  for (const row of value.items) {
    const identity = loginKey(row);
    if (!unique.has(identity)) unique.set(identity, row);
  }
  return [...unique.values()];
}
export function rememberLogin(store: Store, row: KnownLogin) {
  if (!valid(row)) throw Error(t("Compte à mémoriser invalide."));
  const rows = readKnownLogins(store);
  store.setItem(
    key,
    JSON.stringify({
      version: 1,
      items: [row, ...rows.filter((held) => loginKey(held) !== loginKey(row))].slice(0, 20),
    }),
  );
}

import { t } from "../i18n";
import type { requestAede } from "../platform/desktop";
import { engineVersions } from "./product-versions";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";

export interface PlaybackConnection {
  api: number;
  catalogLoaded: boolean;
  storage?: "sqlite" | "json" | "none";
  capabilities?: readonly string[];
  versions: ReturnType<typeof engineVersions>;
  checkedAt: number;
}
/** Probe the captured login, then read public engine metadata; never start or repair playback. */
export async function readPlaybackConnection(
  owner: AccountSession,
  source: SourceId,
  current: () => boolean,
  request: typeof requestAede,
): Promise<PlaybackConnection | undefined> {
  if (!current()) return;
  await readPlaybackSession(owner, source, current, request);
  if (!current()) return;
  const raw = await request<unknown>("/api/v1/status", {}, "GET", null, source, owner);
  if (!current()) return;
  const row = raw as Record<string, unknown>;
  if (
    !row ||
    row.status !== "ok" ||
    !Number.isSafeInteger(row.api_version) ||
    Number(row.api_version) < 0 ||
    typeof row.catalog_loaded !== "boolean" ||
    (row.capabilities !== undefined &&
      (!Array.isArray(row.capabilities) ||
        row.capabilities.some((value) => typeof value !== "string")))
  )
    throw new Error(t("Réponse Aède invalide."));
  return {
    api: Number(row.api_version),
    catalogLoaded: row.catalog_loaded,
    ...(row.catalog_storage === "sqlite" ||
    row.catalog_storage === "json" ||
    row.catalog_storage === "none"
      ? { storage: row.catalog_storage }
      : {}),
    versions: engineVersions(row.versions),
    ...(Array.isArray(row.capabilities) ? { capabilities: row.capabilities } : {}),
    checkedAt: Date.now(),
  };
}

/** Confirm the exact captured account, not merely a successful HTTP response. */
export async function readPlaybackSession(
  owner: AccountSession,
  source: SourceId,
  current: () => boolean,
  request: typeof requestAede,
): Promise<void> {
  const raw = await request<unknown>("/api/auth/v1/session", {}, "GET", null, source, owner);
  if (!current()) return;
  if (
    !raw ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    (raw as Record<string, unknown>).id !== owner.account.id ||
    (raw as Record<string, unknown>).enabled !== true
  )
    throw new Error(t("Réponse Aède invalide."));
}

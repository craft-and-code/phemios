import { sourceCapabilities } from "./album-visibility";
import { referenceSource } from "./sources";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import { parseMoods, type MoodPage } from "./moods";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
/** Trust only a complete page from the requesting source before rendering it or starting playback. */
export function assertMoodWindow(page: MoodPage, source: SourceId, offset: number, limit: number) {
  if (
    page.offset !== offset ||
    page.items.length !== Math.min(limit, Math.max(0, page.total - offset)) ||
    page.items.some(
      (item) =>
        referenceSource(item.reference) !== source ||
        (item.release && referenceSource(item.release) !== source),
    ) ||
    new Set(page.items.map((item) => item.reference)).size !== page.items.length
  )
    throw new Error(t("Ambiances Aède invalides."));
  return page;
}

/** A selection must stay complete and contain each track once across all its pages. */
export async function readMoodPlayback(
  key: {
    session: AccountSession;
    source: SourceId;
    selected: string;
    selection: Pick<MoodPage, "total" | "scanned_at" | "selection_revision">;
    audio: boolean;
  },
  current: () => boolean,
) {
  const { total, scanned_at, selection_revision } = key.selection;
  const items: MoodPage["items"] = [],
    seen = new Set<string>();
  for (let offset = 0; offset < total; offset += 200) {
    if (!current()) return;
    const raw = await requestAede(
      "/api/me/v1/moods",
      {
        mood: key.selected,
        offset: String(offset),
        limit: "200",
        ...(key.audio ? { audio: "true" } : {}),
        ...(selection_revision ? { revision: selection_revision } : {}),
      },
      "GET",
      null,
      key.source,
      key.session,
    );
    if (!current()) return;
    const page = assertMoodWindow(parseMoods(raw), key.source, offset, 200);
    if (
      page.scanned_at !== scanned_at ||
      page.total !== total ||
      page.selection_revision !== selection_revision ||
      page.items.some((item) => seen.has(item.reference))
    )
      throw new Error(t("Sélection modifiée ; resynchronisez la bibliothèque."));
    for (const item of page.items) seen.add(item.reference);
    items.push(...page.items);
  }
  return current() ? { items } : undefined;
}

/** A capability probe and its private page form one captured-owner read. */
export async function readMoodReply(
  key: {
    session: AccountSession;
    source: SourceId;
    selected: string;
    offset: number;
    expected: string;
  },
  current: () => boolean,
) {
  if (!current()) return undefined;
  const capabilities = await sourceCapabilities(key.source, key.session);
  if (!current()) return undefined;
  if (!capabilities.includes("mood_rules"))
    throw new Error(t("Mettez à jour puis redémarrez Aède pour utiliser les ambiances."));
  const page = parseMoods(
    await requestAede(
      "/api/me/v1/moods",
      {
        ...(key.selected ? { mood: key.selected } : {}),
        offset: String(key.offset),
        limit: "50",
        ...(capabilities.includes("mood_audio_features") ? { audio: "true" } : {}),
        ...(key.offset && key.expected ? { revision: key.expected } : {}),
      },
      "GET",
      null,
      key.source,
      key.session,
    ),
  );
  if (!current()) return undefined;
  if (key.offset && key.expected && page.selection_revision !== key.expected)
    throw new Error(t("Sélection modifiée ; resynchronisez la bibliothèque."));
  return {
    page: assertMoodWindow(page, key.source, key.offset, 50),
    audio: capabilities.includes("mood_audio_features"),
    extractable: capabilities.includes("mood_audio_extraction"),
  };
}

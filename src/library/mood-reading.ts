import { createMemo } from "solid-js";
import { sourceCapabilities } from "./album-visibility";
import { referenceSource } from "./sources";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
import { parseMoods, type MoodPage } from "./moods";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { MOOD_PAGE_SIZE } from "../navigation/mood-route";

/** A change of owner or mood retires earlier playback reads, including a round trip. */
export function createMoodPlaybackAdmission(owner: () => object, selected: () => string) {
  const scope = createMemo(() => ({ owner: owner(), selected: selected() }));
  return () => {
    const held = scope();
    return () => scope() === held;
  };
}

/** A confirmed page can fall past the end of a selection after results shrink. */
export function moodRecoveryOffset(page: Pick<MoodPage, "offset" | "total">): number | undefined {
  if (page.offset > 0 && page.offset >= page.total)
    return Math.floor(Math.max(0, page.total - 1) / MOOD_PAGE_SIZE) * MOOD_PAGE_SIZE;
}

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
        limit: String(MOOD_PAGE_SIZE),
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
    page: assertMoodWindow(page, key.source, key.offset, MOOD_PAGE_SIZE),
    audio: capabilities.includes("mood_audio_features"),
    extractable: capabilities.includes("mood_audio_extraction"),
  };
}

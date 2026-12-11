import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import {
  createMoodPlaybackAdmission,
  moodRecoveryOffset,
  readMoodPlayback,
  readMoodReply,
} from "./mood-reading";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const key = {
  session: {
    server: "https://music.example",
    account: { id: "one", username: "one", role: "user" },
  },
  source: "server" as const,
  selected: "",
  offset: 0,
  expected: "",
};
it("does not issue the private mood page after its capability read is retired", async () => {
  let current = true;
  vi.mocked(requestAede).mockImplementation(async (path) => {
    if (path === "/api/v1/status") {
      current = false;
      return { capabilities: ["mood_rules"] };
    }
    return { moods: [], items: [], total: 0, offset: 0, scanned_at: 1 };
  });
  await readMoodReply(key, () => current);
  expect(requestAede).toHaveBeenCalledTimes(1);
});

it("binds capability and private page requests to the captured owner", async () => {
  const revision = "1234567890abcdef";
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["mood_rules", "mood_audio_features"] })
    .mockResolvedValueOnce({
      moods: [],
      items: [],
      total: 0,
      offset: 50,
      scanned_at: 1,
      selection_revision: revision,
    });
  const result = await readMoodReply(
    { ...key, session: { ...key.session }, selected: "calm", offset: 50, expected: revision },
    () => true,
  );
  expect(result?.page.offset).toBe(50);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/moods",
    { mood: "calm", offset: "50", limit: "50", audio: "true", revision },
    "GET",
    null,
    "server",
    key.session,
  );
});
it("does no request for a retired reader and reports malformed current pages", async () => {
  await readMoodReply(key, () => false);
  expect(requestAede).not.toHaveBeenCalled();
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["mood_rules"] })
    .mockResolvedValueOnce({});
  await expect(readMoodReply(key, () => true)).rejects.toThrow();
});

it("rejects a partial mood page instead of passing an incomplete selection to playback", async () => {
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["mood_rules"] })
    .mockResolvedValueOnce({ moods: [], items: [], total: 1, offset: 0, scanned_at: 1 });
  await expect(
    readMoodReply({ ...key, session: { ...key.session }, selected: "calm" }, () => true),
  ).rejects.toThrow(/invalides/);
});

it("reuses the capability answer for the same owner and source across mood pages", async () => {
  const session = { ...key.session };
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path.endsWith("/status")
      ? { capabilities: ["mood_rules"] }
      : { moods: [], items: [], total: 0, offset: 0, scanned_at: 1 },
  );
  await readMoodReply({ ...key, session }, () => true);
  await readMoodReply({ ...key, session, selected: "calm" }, () => true);
  expect(
    vi.mocked(requestAede).mock.calls.filter(([path]) => path.endsWith("/status")),
  ).toHaveLength(1);
});

it("refuses a mood whose second page repeats a track already delivered on the first page", async () => {
  const item = (index: number) => ({
    reference: `track:@phemios/server/${index}`,
    title: `track ${index}`,
    release: null,
    number: 1,
    album_total: 1,
    reason: { tag: null, genre: "Rock" },
  });
  const page = { moods: [], offset: 0, scanned_at: 1, total: 201 };
  const trackPage = { ...page, items: Array.from({ length: 200 }, (_, index) => item(index)) };
  const selected = { ...key, selected: "calm", selection: page, audio: false };
  vi.mocked(requestAede)
    .mockResolvedValueOnce(trackPage)
    .mockResolvedValueOnce({ ...page, offset: 200, items: [item(4)] });
  await expect(readMoodPlayback(selected, () => true)).rejects.toThrow(/Sélection modifiée/);

  vi.mocked(requestAede)
    .mockResolvedValueOnce(trackPage)
    .mockResolvedValueOnce({ ...page, offset: 200, items: [item(200)] });
  const valid = await readMoodPlayback(selected, () => true);
  expect(valid?.items).toHaveLength(201);
  expect(valid?.items[200]).toEqual(item(200));
});

it("uses the captured revision for paging and playback without acoustic features", async () => {
  const revision = "1234567890abcdef";
  const item = {
    reference: "track:@phemios/server/one",
    title: "First",
    release: null,
    number: 1,
    album_total: 1,
    reason: { tag: null, genre: "Rock" },
  };
  const selection = { moods: [], total: 1, offset: 0, scanned_at: 4, selection_revision: revision };
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ ...selection, items: [item] })
    .mockResolvedValueOnce({ capabilities: ["mood_rules"] })
    .mockResolvedValueOnce({ ...selection, offset: 50, items: [] });
  const captured = { ...key, session: { ...key.session }, selected: "calm" };
  await readMoodPlayback({ ...captured, selection, audio: false }, () => true);
  await readMoodReply({ ...captured, offset: 50, expected: revision }, () => true);
  expect(requestAede).toHaveBeenNthCalledWith(
    1,
    "/api/me/v1/moods",
    { mood: "calm", offset: "0", limit: "200", revision },
    "GET",
    null,
    "server",
    key.session,
  );
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/moods",
    { mood: "calm", offset: "50", limit: "50", revision },
    "GET",
    null,
    "server",
    key.session,
  );
});

it("refuses a page whose revision differs from the requested metadata snapshot", async () => {
  const captured = {
    ...key,
    session: { ...key.session },
    selected: "calm",
    offset: 50,
    expected: "1234567890abcdef",
  };
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["mood_rules"] })
    .mockResolvedValueOnce({
      moods: [],
      items: [],
      total: 0,
      offset: 50,
      scanned_at: 1,
      selection_revision: "fedcba0987654321",
    });
  await expect(readMoodReply(captured, () => true)).rejects.toThrow(/Sélection modifiée/);
});

it.each(["mood", "visibility"] as const)(
  "retires a pending playback read after the %s changed and returned",
  async (change) => {
    const originalOwner = {};
    const scope = createRoot((dispose) => {
      const [owner, setOwner] = createSignal(originalOwner);
      const [selected, setSelected] = createSignal("calm");
      return {
        dispose,
        setOwner,
        setSelected,
        capture: createMoodPlaybackAdmission(owner, selected),
      };
    });
    let deliver!: (page: unknown) => void;
    vi.mocked(requestAede).mockImplementationOnce(
      () => new Promise((resolve) => (deliver = resolve)),
    );
    const selection = { moods: [], total: 1, offset: 0, scanned_at: 4 };
    try {
      const pending = readMoodPlayback(
        { ...key, selected: "calm", audio: false, selection },
        scope.capture(),
      );
      if (change === "mood") {
        scope.setSelected("party");
        scope.setSelected("calm");
      } else {
        scope.setOwner({});
        scope.setOwner(originalOwner);
      }
      deliver({
        ...selection,
        items: [
          {
            reference: "track:@phemios/server/one",
            title: "First",
            release: null,
            number: 1,
            album_total: 1,
            reason: { tag: null, genre: "Rock" },
          },
        ],
      });
      await expect(pending).resolves.toBeUndefined();
    } finally {
      scope.dispose();
    }
  },
);

it("moves an obsolete mood page to the last available offset", () => {
  expect(moodRecoveryOffset({ offset: 100, total: 103 })).toBeUndefined();
  expect(moodRecoveryOffset({ offset: 100, total: 51 })).toBe(50);
  expect(moodRecoveryOffset({ offset: 50, total: 0 })).toBe(0);
  expect(moodRecoveryOffset({ offset: 0, total: 0 })).toBeUndefined();
});

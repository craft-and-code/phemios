import { beforeEach, expect, it, vi } from "vitest";
import { createRoot } from "solid-js";
import { createManualCollection } from "./collection-content";
import { createSavedCollection, saveWorkshopCollection } from "./collection-save";
import { createPersonalReads } from "./personal-reads";
import { requestAede } from "../platform/desktop";

vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const request = vi.mocked(requestAede);
const capabilities = { capabilities: ["advanced_search", "collection_rule_edit_v1"] };
const owner = () => ({
  server: "fixture",
  account: { id: "owner", username: "Owner", role: "user" },
});
const saved = {
  id: "collection-" + "a".repeat(64),
  revision: "b".repeat(32),
  name: "Jazz",
  expression: "",
  kind: "manual",
  member_count: 2,
  can_restore_rule: true,
};
const tracks = ["one", "two"].map((key) => ({
  reference: "track:" + key,
  title: key,
  release: null,
  album_title: null,
  disc_no: null,
  track_no: null,
  album_position: null,
  duration_ms: null,
  analysis_available: false,
  spectrum_available: false,
}));
function page(items = tracks) {
  return { items, total: items.length, offset: 0, limit: 50, scanned_at: 4 };
}

beforeEach(() => request.mockReset());

it("publishes the chosen references in one frozen, create-only owner-bound write", async () => {
  const account = owner();
  request
    .mockResolvedValueOnce(capabilities)
    .mockResolvedValueOnce(page())
    .mockResolvedValueOnce(saved);
  const selection = ["track:one", "track:two", "track:one"];
  expect(await saveWorkshopCollection(" Jazz ", selection, "server", account, () => true)).toEqual(
    saved,
  );
  const expression = 'ref:="track:one" OR ref:="track:two"';
  expect(request).toHaveBeenNthCalledWith(
    2,
    "/api/me/v1/search",
    {
      expression,
      offset: "0",
      limit: "50",
    },
    "GET",
    null,
    "server",
    account,
  );
  expect(request).toHaveBeenNthCalledWith(
    3,
    "/api/me/v1/collection",
    { name: "Jazz" },
    "PUT",
    { expression, freeze: true, create_only: true },
    "server",
    account,
  );
});

it("refuses a stale selection or retired owner before writing", async () => {
  const selection = ["track:one", "track:two"];
  request.mockResolvedValueOnce(capabilities).mockResolvedValueOnce(page(tracks.slice(0, 1)));
  await expect(
    saveWorkshopCollection("Jazz", selection, "server", owner(), () => true),
  ).rejects.toThrow("La bibliothèque a changé");
  expect(request).toHaveBeenCalledTimes(2);
  request.mockClear();
  let active = true;
  request.mockResolvedValueOnce(capabilities).mockImplementationOnce(async () => {
    active = false;
    return page();
  });
  expect(
    await saveWorkshopCollection("Jazz", selection, "server", owner(), () => active),
  ).toBeUndefined();
  expect(request).toHaveBeenCalledTimes(2);
});

it("refuses an empty workshop selection before writing", async () => {
  request.mockResolvedValueOnce(capabilities);
  await expect(saveWorkshopCollection("Jazz", [], "server", owner(), () => true)).rejects.toThrow(
    "Origines de collection incompatibles",
  );
  expect(request).toHaveBeenCalledTimes(1);
});

it("guards the exact member count in the freeze write when the engine supports it", async () => {
  const account = owner();
  request
    .mockResolvedValueOnce({
      capabilities: [...capabilities.capabilities, "collection_freeze_count_v1"],
    })
    .mockResolvedValueOnce(saved);
  const selection = ["track:one", "track:two", "track:one"];
  expect(await saveWorkshopCollection("Jazz", selection, "server", account, () => true)).toEqual(
    saved,
  );
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenLastCalledWith(
    "/api/me/v1/collection",
    { name: "Jazz" },
    "PUT",
    {
      expression: 'ref:="track:one" OR ref:="track:two"',
      freeze: true,
      create_only: true,
      expected_track_count: 2,
    },
    "server",
    account,
  );
});

it.each(["workshop", "smart", "manual"] as const)(
  "refreshes the matching collections gallery if a %s write succeeds after navigation",
  async (kind) => {
    let active = true;
    let acknowledge!: (row: unknown) => void;
    const write = new Promise((resolve) => {
      acknowledge = resolve;
    });
    const account = owner();
    request.mockImplementation(async (_path, _query, method) =>
      method === "PUT"
        ? write
        : {
            capabilities: [
              ...capabilities.capabilities,
              "collection_freeze_count_v1",
              "manual_collections_v1",
            ],
          },
    );
    const current = () => active;
    const saving =
      kind === "workshop"
        ? saveWorkshopCollection("Jazz", ["track:one", "track:two"], "server", account, current)
        : kind === "smart"
          ? createSavedCollection("Jazz", "genre:Jazz", current, "server", false, account)
          : createManualCollection("Jazz", "server", account, current);
    await vi.waitFor(() => expect(request.mock.lastCall?.[2]).toBe("PUT"));
    active = false;

    vi.stubGlobal("window", new EventTarget());
    const read = vi
      .fn()
      .mockResolvedValueOnce({ items: [], total: 0 })
      .mockResolvedValue({
        items: [saved],
        total: 1,
      });
    const otherRead = vi.fn().mockResolvedValue({ items: [], total: 0 });
    const app = createRoot((dispose) => ({
      dispose,
      gallery: createPersonalReads(
        () => "collections",
        () => account,
        () => 0,
        read,
        { source: () => "server" },
      ),
      otherGallery: createPersonalReads(
        () => "collections",
        () => account,
        () => 0,
        otherRead,
        { source: () => "local" },
      ),
    }));
    try {
      await vi.waitFor(() => expect(app.gallery.page()?.data?.total).toBe(0));
      acknowledge(saved);
      expect(await saving).toBe(kind === "smart" ? false : undefined);
      await vi.waitFor(() => expect(app.gallery.page()?.data?.items).toEqual([saved]));
      expect(otherRead).toHaveBeenCalledOnce();
    } finally {
      app.dispose();
      vi.unstubAllGlobals();
    }
  },
);

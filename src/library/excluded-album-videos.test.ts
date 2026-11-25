import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createExcludedAlbumVideos } from "./excluded-album-videos";
import type { AccountSession, Annotation } from "./server";
import { readAlbumVideos } from "./album-video";
import { requestAede } from "../platform/desktop";
vi.mock("./album-video", () => ({ readAlbumVideos: vi.fn() }));
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const owner = (): AccountSession => ({
  server: "",
  account: { id: "one", username: "one", role: "user" },
});
const reference = "release:@phemios/local/ep";
const id = "0123456789abcdef";
const annotation: Annotation = {
  reference,
  catalogue_title: "Portishead EP",
  loved: false,
  rating: null,
  note: null,
  tags: [],
  excluded_videos: [id],
};
const list = {
  items: [
    { id, selection_key: id, name: "01 Clip.mp4", bytes: 500, duration_ms: 1000 },
    { id: "0000000000000001", name: "Included.mp4", bytes: 600, duration_ms: null },
  ],
  stream: true,
  compact: false,
  excluded: [id],
};
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
function fixture() {
  return createRoot((dispose) => {
    const [session, setSession] = createSignal<AccountSession | undefined>(owner());
    const [annotations, setAnnotations] = createSignal<Record<string, Annotation | undefined>>({
      [reference]: structuredClone(annotation),
      "release:foreign": { ...structuredClone(annotation), reference: "release:foreign" },
    });
    const [ready, setReady] = createSignal(true);
    const videos = createExcludedAlbumVideos({
      source: () => "local",
      session,
      get annotations() {
        return annotations();
      },
      ready,
      publish: (ref, saved) => setAnnotations((rows) => ({ ...rows, [ref]: saved ?? undefined })),
    });
    return { dispose, videos, setSession, setReady, setAnnotations, session };
  });
}
it("shows only the selected library's excluded videos, without fetching included albums", async () => {
  vi.mocked(readAlbumVideos).mockResolvedValue(list);
  const host = fixture();
  try {
    await settle();
    expect(readAlbumVideos).toHaveBeenLastCalledWith(reference, host.session());
    expect(host.videos.items()).toEqual([
      { reference, title: "Portishead EP", items: [list.items[0]] },
    ]);
    vi.mocked(requestAede).mockResolvedValue({
      reference,
      annotation: { ...annotation, excluded_videos: [] },
    });
    await host.videos.include(reference, id);
    expect(requestAede).toHaveBeenLastCalledWith(
      "/api/me/v1/annotation",
      { ref: reference },
      "PUT",
      { video_exclusion: { id, hidden: false } },
      "local",
      host.session(),
    );
    await settle();
    expect(host.videos.items()).toEqual([]);
  } finally {
    host.dispose();
  }
});
it("retires a slow response when the immutable login changes or the view is disposed", async () => {
  let finish!: (value: typeof list) => void;
  vi.mocked(readAlbumVideos).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const host = fixture();
  try {
    await settle();
    host.setSession(undefined);
    finish(list);
    await settle();
    expect(host.videos.items()).toEqual([]);
    host.setSession(owner());
    await settle();
    host.dispose();
    finish(list);
    await settle();
    expect(host.videos.items()).toEqual([]);
  } finally {
    host.dispose();
  }
});
it("waits for the complete annotation snapshot and retains failed inclusion for retry", async () => {
  vi.mocked(readAlbumVideos).mockResolvedValue(list);
  const host = fixture();
  try {
    host.setReady(false);
    await settle();
    expect(host.videos.items()).toEqual([]);
    host.setReady(true);
    await settle();
    vi.mocked(requestAede).mockRejectedValue(Error("Unavailable"));
    await host.videos.include(reference, id);
    expect(host.videos.error()).toBe("Unavailable");
    expect(host.videos.items()[0]?.items).toHaveLength(1);
  } finally {
    host.dispose();
  }
});

it("loads only ten affected albums per page and retires the previous page", async () => {
  vi.mocked(readAlbumVideos).mockReset().mockResolvedValue(list);
  const host = fixture();
  try {
    await settle();
    vi.mocked(readAlbumVideos).mockClear();
    host.setAnnotations(
      Object.fromEntries(
        Array.from({ length: 12 }, (_, index) => {
          const reference = `release:@phemios/local/album-${index}`;
          return [
            reference,
            {
              ...structuredClone(annotation),
              reference,
              catalogue_title: `Album ${String(index).padStart(2, "0")}`,
            },
          ];
        }),
      ),
    );
    await settle();
    expect(host.videos.items()).toHaveLength(10);
    expect(readAlbumVideos).toHaveBeenCalledTimes(10);
    host.videos.setOffset(10);
    expect(host.videos.items()).toEqual([]);
    await settle();
    expect(host.videos.items().map((row) => row.title)).toEqual(["Album 10", "Album 11"]);
    expect(readAlbumVideos).toHaveBeenCalledTimes(12);
  } finally {
    host.dispose();
  }
});

it("does not publish an inclusion confirmation into a replaced login", async () => {
  vi.mocked(readAlbumVideos).mockResolvedValue(list);
  const host = fixture();
  try {
    await settle();
    let finish!: (value: unknown) => void;
    vi.mocked(requestAede).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const pending = host.videos.include(reference, id);
    host.setSession(undefined);
    finish({ reference, annotation: { ...annotation, excluded_videos: [] } });
    await pending;
    expect(host.videos.total()).toBe(1);
    expect(host.videos.items()).toEqual([]);
  } finally {
    host.dispose();
  }
});

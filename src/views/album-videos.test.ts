import { createComponent, createMemo, createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { AlbumVideos } from "./AlbumVideos";
import type { Album } from "../library/types";
import type { AccountSession } from "../library/server";
import type { AlbumVideosView } from "../components/AlbumVideosView";
const fixture = vi.hoisted(() => ({
  library: vi.fn(),
  read: vi.fn(),
  write: vi.fn(),
  view: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  createComponent,
  memo: createMemo,
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../platform/desktop", () => ({ requestAede: fixture.write }));
vi.mock("../library/album-video", () => ({ readAlbumVideos: fixture.read }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/AlbumVideosView", () => ({ AlbumVideosView: fixture.view }));
const settle = async () => {
  for (let i = 0; i < 10; i++) await Promise.resolve();
};
it("keeps the video list mounted and its confirmed selection when an annotation republishes the same album", async () => {
  await createRoot(async (dispose) => {
    try {
      fixture.view.mockClear();
      fixture.read.mockClear();
      const owner = { account: { role: "user" } } as AccountSession;
      const [album, setAlbum] = createSignal<Album>({
        reference: "release:bonus",
        title: "Bonus",
        artist: null,
        year: null,
        tags: [],
        compilation: false,
      });
      const id = "0000000000000001";
      fixture.read.mockResolvedValue({
        items: [{ id, selection_key: id, name: "01 Clip.mp4", duration_ms: 1000, bytes: 100 }],
        excluded: [],
        compact: true,
        stream: true,
      });
      let finish!: (value: unknown) => void;
      fixture.write.mockReturnValue(
        new Promise((resolve) => {
          finish = resolve;
        }),
      );
      fixture.library.mockReturnValue({
        sessionFor: () => owner,
        parental: { viewScope: () => "open" },
        updateAnnotation: () => setAlbum({ ...album() }),
        player: {
          canStart: () => true,
          busy: () => false,
          appending: () => false,
          device: () => "output",
          queue: () => [],
        },
      });
      createComponent(AlbumVideos, {
        get album() {
          return album();
        },
        audioCount: 1,
      });
      await settle();
      expect(fixture.read).toHaveBeenCalledTimes(1);
      expect(fixture.view).toHaveBeenCalledTimes(1);
      const props = fixture.view.mock.calls[0]![0] as Parameters<typeof AlbumVideosView>[0];
      const items = props.items;
      props.onToggle!(0);
      await settle();
      expect(props.items).toBe(items);
      expect(props.disabled).toBe(true);
      finish({
        reference: album().reference,
        annotation: {
          reference: album().reference,
          loved: false,
          rating: null,
          note: null,
          tags: [],
          excluded_videos: [id],
        },
      });
      await settle();
      expect(fixture.read).toHaveBeenCalledTimes(1);
      expect(fixture.view).toHaveBeenCalledTimes(1);
      expect(props.items).toBe(items);
      expect(props.excluded).toEqual([id]);
      expect(props.disabled).toBe(false);
      setAlbum({ ...album(), reference: "release:other" });
      await settle();
      expect(fixture.read).toHaveBeenCalledTimes(2);
      expect(fixture.view).toHaveBeenCalledTimes(2);
    } finally {
      dispose();
    }
  });
});

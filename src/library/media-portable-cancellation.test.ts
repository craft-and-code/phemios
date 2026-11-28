import { expect, it, vi } from "vitest";
import { browserRadioMedia } from "../radio/browser-media";
import { browserPodcastMedia } from "../podcasts/browser-media";
import { mediaFixture } from "../podcasts/browser-media.test-fixtures";
import { deferred } from "../imports/test-fixtures";
it.each([browserRadioMedia, browserPodcastMedia])(
  "a delayed relay cannot replace the source of a successor media visit",
  async (create) => {
    const f = mediaFixture();
    let finish!: (value: { url: string; release: () => void }) => void;
    const oldRelease = vi.fn(),
      newRelease = vi.fn();
    const proxy = vi.fn(async (): Promise<{ url: string; release: () => void }> => ({
      url: "http://127.0.0.1:1/new/0",
      release: newRelease,
    }));
    proxy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const media = create({
      audio: f.createAudio,
      dsp: { portable: () => true, proxy, captureElement: async () => () => {} },
    });
    media.source("https://example.test/old.mp3");
    const old = media.play();
    await vi.waitFor(() => expect(proxy).toHaveBeenCalledOnce());
    media.source("https://example.test/new.mp3");
    await media.play();
    finish({ url: "http://127.0.0.1:1/old/0", release: oldRelease });
    await old;
    expect(f.audios[0]?.src).toBe("http://127.0.0.1:1/new/0");
    expect(oldRelease).toHaveBeenCalledOnce();
    expect(newRelease).not.toHaveBeenCalled();
    media.release();
    expect(newRelease).toHaveBeenCalledOnce();
  },
);

for (const [kind, create] of [
  ["radio", browserRadioMedia],
  ["podcast", browserPodcastMedia],
] as const)
  it.each(["before", "after"] as const)(
    `${kind}: a stale capture settling %s final release cannot discard the current decoder cleanup`,
    async (completion) => {
      const f = mediaFixture();
      const oldCapture = deferred<() => void>();
      const releaseOld = vi.fn(),
        releaseCurrent = vi.fn();
      const captureElement = vi.fn<(_node: HTMLMediaElement) => Promise<() => void>>(
        async () => releaseCurrent,
      );
      captureElement.mockReturnValueOnce(oldCapture.promise);
      const media = create({
        audio: f.createAudio,
        dsp: {
          portable: () => true,
          proxy: async (url) => ({ url, release: () => {} }),
          captureElement,
        },
      });
      media.source("https://example.test/old.mp3");
      const obsolete = media.play();
      await vi.waitFor(() => expect(captureElement).toHaveBeenCalledOnce());
      media.source("https://example.test/current.mp3");
      await media.play();
      expect(releaseCurrent).not.toHaveBeenCalled();
      if (completion === "after") media.release();
      oldCapture.resolve(releaseOld);
      await obsolete;
      if (completion === "before") media.release();
      expect(releaseCurrent).toHaveBeenCalledOnce();
      expect(releaseOld).toHaveBeenCalledOnce();
      expect(f.audios[0]?.play).toHaveBeenCalledOnce();
    },
  );

import { expect, it, vi } from "vitest";
import { browserRadioMedia } from "../radio/browser-media";
import { browserPodcastMedia } from "../podcasts/browser-media";
import { mediaFixture } from "../podcasts/browser-media.test-fixtures";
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

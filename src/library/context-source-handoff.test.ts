import { expect, it, vi } from "vitest";
import { mountLibrary } from "./context-test-fixtures";
import { createPlayback } from "./playback";
import { createDvdPlayback } from "../dvd/playback";
import { createMtvSession } from "../mtv/session";
import { createRadioPlayback } from "../radio/playback";
import { createPodcastPlayback } from "../podcasts/playback";
import { createAlbumVideoPlayback } from "./album-video-playback";
import { createNetworkAudio } from "../network-audio/controller";
import { deferred } from "../imports/test-fixtures";
vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});
vi.mock("./playback", async (original) => {
  const module = await original<typeof import("./playback")>();
  return { ...module, createPlayback: vi.fn(module.createPlayback) };
});
vi.mock("../dvd/playback", async (original) => {
  const module = await original<typeof import("../dvd/playback")>();
  return { ...module, createDvdPlayback: vi.fn(module.createDvdPlayback) };
});
vi.mock("../mtv/session", async (original) => {
  const module = await original<typeof import("../mtv/session")>();
  return { ...module, createMtvSession: vi.fn(module.createMtvSession) };
});
vi.mock("../radio/playback", async (original) => {
  const module = await original<typeof import("../radio/playback")>();
  return { ...module, createRadioPlayback: vi.fn(module.createRadioPlayback) };
});
vi.mock("../podcasts/playback", async (original) => {
  const module = await original<typeof import("../podcasts/playback")>();
  return { ...module, createPodcastPlayback: vi.fn(module.createPodcastPlayback) };
});
vi.mock("./album-video-playback", async (original) => {
  const module = await original<typeof import("./album-video-playback")>();
  return { ...module, createAlbumVideoPlayback: vi.fn(module.createAlbumVideoPlayback) };
});
vi.mock("../network-audio/controller", async (original) => {
  const module = await original<typeof import("../network-audio/controller")>();
  return { ...module, createNetworkAudio: vi.fn(module.createNetworkAudio) };
});
async function fixture() {
  const library = mountLibrary();
  await library.enableLocal();
  const audible = new Set(["native", "dvd", "mtv", "radio", "podcast", "video", "network"]);
  const retire = (source: string) => () => {
    audible.delete(source);
  };
  const nativePlayer = vi.mocked(createPlayback).mock.results.at(-1)!.value as ReturnType<
    typeof createPlayback
  >;
  const native = vi
    .spyOn(nativePlayer, "pauseForHandoff")
    .mockImplementation(async () => retire("native")());
  const dvd = vi
    .spyOn(library.dvd, "pauseForHandoff")
    .mockImplementation(async () => retire("dvd")());
  const mtv = vi
    .spyOn(library.mtv, "pauseForHandoff")
    .mockImplementation(async () => retire("mtv")());
  vi.spyOn(library.radio, "stop").mockImplementation(retire("radio"));
  vi.spyOn(library.podcast, "stop").mockImplementation(retire("podcast"));
  vi.spyOn(library.podcast, "pause").mockImplementation(retire("podcast"));
  vi.spyOn(library.albumVideo, "stop").mockImplementation(retire("video"));
  vi.spyOn(library.albumVideo, "pause").mockImplementation(retire("video"));
  vi.spyOn(library.networkAudio, "active").mockImplementation(() => audible.has("network"));
  const network = vi
    .spyOn(library.networkAudio, "stop")
    .mockImplementation(async () => retire("network")());
  const park = vi.spyOn(library.mediaDsp, "park").mockResolvedValue(undefined);
  const prepare = vi.spyOn(library.mediaDsp, "prepare").mockResolvedValue(undefined);
  const gates = {
    native: vi.mocked(createPlayback).mock.lastCall![5]!.beforeOutput!,
    cd: vi.mocked(createPlayback).mock.lastCall![5]!.beforeOutput!,
    dvd: vi.mocked(createDvdPlayback).mock.lastCall![0].prepare,
    radio: vi.mocked(createRadioPlayback).mock.lastCall![1],
    podcast: vi.mocked(createPodcastPlayback).mock.lastCall![0]!,
    video: vi.mocked(createAlbumVideoPlayback).mock.lastCall![0].prepare,
    "video-resume": vi.mocked(createAlbumVideoPlayback).mock.lastCall![0].beforeResume!,
    mtv: vi.mocked(createMtvSession).mock.lastCall![0].prepare,
    streaming: library.prepareStreaming,
    network: vi.mocked(createNetworkAudio).mock.lastCall![0].beforeStart,
  };
  return { library, audible, gates, native, dvd, mtv, network, park, prepare };
}
it.each([
  "native",
  "cd",
  "dvd",
  "radio",
  "podcast",
  "video",
  "video-resume",
  "mtv",
  "streaming",
  "network",
] as const)(
  "%s admission retires every competing source before output preparation",
  async (target) => {
    const f = await fixture();
    await f.gates[target](() => true);
    const retained = target === "cd" ? "native" : target === "video-resume" ? "video" : target;
    expect([...f.audible]).toEqual(retained === "streaming" ? [] : [retained]);
    expect(f.library.streamingSuspended()).toBe(target !== "streaming");
    expect(f.park).toHaveBeenCalledOnce();
  },
);
it.each(["dvd", "mtv", "network"] as const)(
  "refuses a new radio when %s retirement fails",
  async (source) => {
    const f = await fixture();
    f[source].mockRejectedValueOnce(Error("Retirement refused"));
    await expect(f.gates.radio(() => true)).rejects.toThrow("Retirement refused");
    expect(f.native).not.toHaveBeenCalled();
    expect(f.prepare).not.toHaveBeenCalled();
  },
);
it("refuses output while a network receiver remains active after Stop", async () => {
  const f = await fixture();
  f.network.mockResolvedValueOnce(undefined);
  await expect(f.gates.native(() => true)).rejects.toThrow(/diffusion réseau/);
  expect(f.park).not.toHaveBeenCalled();
});
it("a superseded handoff cannot retire successor decoders or prepare their output", async () => {
  const f = await fixture(),
    held = deferred<void>();
  let current = true;
  f.dvd.mockReturnValueOnce(held.promise);
  const pending = f.gates.radio(() => current);
  current = false;
  held.resolve();
  await pending;
  expect([...f.audible]).toEqual(["native", "dvd", "mtv", "radio", "podcast", "video", "network"]);
  expect(f.mtv).not.toHaveBeenCalled();
  expect(f.native).not.toHaveBeenCalled();
  expect(f.prepare).not.toHaveBeenCalled();
});

it.each(["stop_unconfirmed", "failed"])(
  "refuses output after a receiver reports %s instead of confirmed Stop",
  async (status) => {
    const f = await fixture();
    vi.spyOn(f.library.networkAudio, "run").mockReturnValue({ id: 7, status });
    await expect(f.gates.native(() => true)).rejects.toThrow(/diffusion réseau/);
    expect(f.park).not.toHaveBeenCalled();
  },
);
it("cancels an unaccepted network Play before admitting another source", async () => {
  const f = await fixture();
  f.audible.delete("network");
  vi.spyOn(f.library.networkAudio, "busy").mockReturnValue(true);
  const cancel = vi.spyOn(f.library.networkAudio, "cancelRead").mockImplementation(() => {});
  await f.gates.native(() => true);
  expect(cancel).toHaveBeenCalledOnce();
});
it("a competing source cancels provider preparation without unmounting its frame before PCM parking", async () => {
  const f = await fixture(),
    held = deferred<void>();
  f.dvd.mockReturnValueOnce(held.promise);
  const old = f.gates.streaming(() => true);
  f.park.mockImplementationOnce(async () => {
    expect(f.library.streamingSuspended()).toBe(false);
  });
  await f.gates.native(() => true);
  expect(f.library.streamingSuspended()).toBe(true);
  held.resolve();
  await expect(old).rejects.toThrow(/sortie audio/);
  expect(f.prepare).not.toHaveBeenCalled();
});

it("waits for a submitted network Play before Stop and local output parking", async () => {
  const f = await fixture(),
    accepted = deferred<void>();
  vi.spyOn(f.library.networkAudio, "pendingStart").mockReturnValue(accepted.promise);
  const pending = f.gates.native(() => true);
  await vi.waitFor(() => expect(f.mtv).toHaveBeenCalled());
  expect(f.network).not.toHaveBeenCalled();
  expect(f.park).not.toHaveBeenCalled();
  accepted.resolve();
  await pending;
  expect(f.network).toHaveBeenCalledOnce();
  expect(f.park).toHaveBeenCalledOnce();
});

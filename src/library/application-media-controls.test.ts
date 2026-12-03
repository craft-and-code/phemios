import { afterEach, expect, it, vi } from "vitest";
import { applicationFixture } from "./application-test-fixtures";
import { readPodcastFeed, searchRadio } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({
  requestAede: vi.fn(),
  readPodcastFeed: vi.fn(),
  searchRadio: vi.fn(),
}));
vi.mock("../radio/directory", () => ({
  parseStations: (stations: unknown) => ({ stations, more: false }),
}));
vi.mock("../podcasts/feed", () => ({
  podcastUrl: (url: string) => url,
  parsePodcastFeed: (value: unknown) => value,
}));
vi.mock("../mtv/catalog", () => ({
  readMtvCatalog: vi.fn(async () => ({
    channels: [{ value: "metal", label: "Metal" }],
    years: [1994],
  })),
}));
let dispose = () => {};
afterEach(() => {
  dispose();
  vi.clearAllMocks();
});
function setup() {
  const test = applicationFixture();
  dispose = test.dispose;
  return test;
}
it("plays only an exact station returned by explicit discovery and checks parental admission", async () => {
  const test = setup();
  vi.mocked(searchRadio).mockResolvedValue([test.station]);
  await expect(
    test.run({ type: "radio", operation: "play", uuid: test.station.uuid }),
  ).rejects.toThrow("Search");
  await test.run({ type: "radio", operation: "search", query: "Jazz" });
  await test.run({ type: "radio", operation: "play", uuid: test.station.uuid });
  expect(test.library.radio.start).toHaveBeenCalledWith(test.station);
  test.library.parental.radioAllowed.mockReturnValue(false);
  await expect(test.run({ type: "radio", operation: "search", query: "Jazz" })).rejects.toThrow(
    "unavailable",
  );
  expect(searchRadio).toHaveBeenCalledOnce();
});
it("reuses the podcast player for an exact episode and refuses a late account lookup", async () => {
  const test = setup();
  vi.mocked(readPodcastFeed).mockResolvedValue(test.podcast as unknown as string);
  await test.run({
    type: "podcast",
    operation: "play",
    feed: test.podcast.url,
    episode: "episode-one",
  });
  expect(test.library.podcast.start).toHaveBeenCalledWith(test.podcast, test.podcast.episodes[0]);
  await expect(
    test.run({ type: "podcast", operation: "play", feed: test.podcast.url, episode: "unknown" }),
  ).rejects.toThrow("exact episode");
});
it("refuses a blocked podcast before reading its episodes or preparing playback", async () => {
  const test = setup();
  test.library.parental.podcastAllowed.mockReturnValue(false);
  vi.mocked(readPodcastFeed).mockResolvedValue(test.podcast as unknown as string);
  for (const operation of ["episodes", "play"] as const)
    await expect(test.run({ type: "podcast", operation, feed: test.podcast.url })).rejects.toThrow(
      "unavailable",
    );
  expect(test.library.parental.podcastAllowed).toHaveBeenCalledWith(test.podcast.url);
  expect(readPodcastFeed).not.toHaveBeenCalled();
  expect(test.library.podcast.start).not.toHaveBeenCalled();
});

it("status calls never pause, stop or launch another media", async () => {
  const test = setup();
  for (const type of ["radio", "podcast", "mtv"] as const)
    await test.run({ type, operation: "status" });
  expect(test.library.radio.stop).not.toHaveBeenCalled();
  expect(test.library.podcast.stop).not.toHaveBeenCalled();
  expect(test.mtv.stop).not.toHaveBeenCalled();
  expect(test.mtv.start).not.toHaveBeenCalled();
});
it("requires exact Chromecast inspection and explicit recognition before beginning a share", async () => {
  const test = setup(),
    device = test.presentation.devices()[0]!;
  await expect(
    test.run({
      type: "television",
      protocol: "chromecast",
      operation: "start",
      device: device.endpoint,
    }),
  ).rejects.toThrow("recognize");
  await test.run({
    type: "television",
    protocol: "chromecast",
    operation: "inspect",
    device: device.endpoint,
  });
  await test.run({
    type: "television",
    protocol: "chromecast",
    operation: "start",
    device: device.endpoint,
    recognized: true,
    replace: false,
  });
  expect(test.presentation.setTrusted).toHaveBeenCalledWith(true);
  expect(test.presentation.begin).toHaveBeenCalledOnce();
});

it("honours subscription offsets and limits instead of returning the first page repeatedly", async () => {
  const test = setup();
  test.library.podcastSubscriptions.feeds = () =>
    [0, 1, 2].map((n) => ({
      url: `https://podcast.example/${n}`,
      title: `Feed ${n}`,
      author: "Example",
      episodes: [],
    }));
  expect(
    await test.run({ type: "podcast", operation: "subscriptions", offset: 1, limit: 1 }),
  ).toMatchObject({
    offset: 1,
    total: 3,
    next_offset: 2,
    items: [{ feed: "https://podcast.example/1", title: "Feed 1" }],
  });
  expect(
    await test.run({ type: "podcast", operation: "subscriptions", offset: 3, limit: 1 }),
  ).toMatchObject({ offset: 3, total: 3, next_offset: null, items: [] });
});

it("acknowledges radio playback with large valid directory metadata without an oversized reply", async () => {
  const test = setup();
  const { parseStations } =
    await vi.importActual<typeof import("../radio/directory")>("../radio/directory");
  const station = parseStations([
    {
      stationuuid: test.station.uuid,
      name: "É".repeat(4096),
      country: "France",
      tags: "jazz".repeat(1024),
      codec: "MP3",
      bitrate: 192,
    },
  ]).stations[0]!;
  vi.mocked(searchRadio).mockResolvedValue([station]);
  await test.run({ type: "radio", operation: "search", query: "Example" });
  await expect(
    test.run({ type: "radio", operation: "play", uuid: station.uuid }),
  ).resolves.toMatchObject({ kind: "radio", status: "playing", station: { uuid: station.uuid } });
  expect(test.library.radio.start).toHaveBeenCalledExactlyOnceWith(station);
});

it("discovers AirPlay receivers but never opens an OS picker from an unpaired MCP start", async () => {
  const test = setup();
  await test.run({ type: "television", protocol: "airplay", operation: "discover" });
  expect(test.presentation.discover).toHaveBeenCalledWith("airplay");
  await expect(
    test.run({ type: "television", protocol: "airplay", operation: "start" }),
  ).rejects.toThrow("pair");
  expect(test.presentation.begin).not.toHaveBeenCalled();
});

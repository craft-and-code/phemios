import { afterEach, expect, it, vi } from "vitest";
import { readTagSelection } from "./selection";
import { readLibrarySelection } from "../library/selection-read";
import { owner } from "./test-fixtures";
import type { Album } from "../library/types";
vi.mock("../library/selection-read", () => ({ readLibrarySelection: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const album: Album = {
  reference: "release:@phemios/local/album",
  artist: null,
  title: "Album",
  year: 2001,
  compilation: false,
  tags: [],
  trackCount: 2,
};
const picked = {
  key: "album",
  title: "Album",
  detail: "",
  source: "local" as const,
  reference: album.reference,
};
const rows = ["one", "two"].map((name, index) => ({
  reference: `track:@phemios/local/${name}`,
  title: name,
  release: album.reference,
  number: index + 1,
  album_total: 2,
}));
const list = {
  stream: true,
  compact: true,
  excluded: ["bbbbbbbbbbbbbbbb"],
  items: [
    {
      id: "1111111111111111",
      selection_key: "aaaaaaaaaaaaaaaa",
      name: "one.mp4",
      bytes: 10,
      duration_ms: 100,
    },
    {
      id: "2222222222222222",
      selection_key: "bbbbbbbbbbbbbbbb",
      name: "two.mp4",
      bytes: 10,
      duration_ms: 100,
    },
  ],
};
it.each([true, false])(
  "includes excluded audio and video exactly when requested (%s)",
  async (include) => {
    vi.mocked(readLibrarySelection)
      .mockResolvedValueOnce({ items: rows })
      .mockResolvedValueOnce({ items: rows.slice(1) });
    const result = await readTagSelection(
      picked,
      owner,
      [album],
      [],
      1,
      () => true,
      include,
      async () => list,
    );
    expect(result).toHaveLength(include ? 4 : 2);
    expect(result!.filter((row) => row.video)).toHaveLength(include ? 2 : 1);
    expect(readLibrarySelection).toHaveBeenNthCalledWith(
      1,
      picked,
      owner,
      [album],
      1,
      expect.any(Function),
      true,
      false,
    );
  },
);
it("keeps admitted videos when every audio track is excluded and retires stale lookups", async () => {
  vi.mocked(readLibrarySelection)
    .mockResolvedValueOnce({ items: rows })
    .mockResolvedValueOnce({ items: [] });
  expect(
    (await readTagSelection(
      picked,
      owner,
      [album],
      [],
      1,
      () => true,
      false,
      async () => list,
    ))!,
  ).toHaveLength(1);
  let current = true;
  vi.mocked(readLibrarySelection).mockResolvedValueOnce({ items: rows });
  const result = await readTagSelection(
    picked,
    owner,
    [album],
    [],
    1,
    () => current,
    true,
    async () => {
      current = false;
      return list;
    },
  );
  expect(result).toBeUndefined();
});

it("bounds parallel video discovery at four albums, preserves order and retires stale results", async () => {
  const albums = Array.from({ length: 9 }, (_, index) => ({
    ...album,
    reference: `release:@phemios/local/album${index}`,
  }));
  const tracks = albums.map((a, index) => ({
    ...rows[0]!,
    reference: `track:@phemios/local/t${index}`,
    release: a.reference,
  }));
  vi.mocked(readLibrarySelection).mockResolvedValue({ items: tracks });
  const resolvers: ((value: typeof list) => void)[] = [];
  const calls: string[] = [];
  const read = vi.fn((reference: string) => {
    calls.push(reference);
    return new Promise<typeof list>((resolve) => resolvers.push(resolve));
  });
  let current = true;
  const pending = readTagSelection(
    { ...picked, reference: "artist:@phemios/local/artist" },
    owner,
    albums,
    [],
    1,
    () => current,
    true,
    read,
  );
  await vi.waitFor(() => expect(calls).toHaveLength(4));
  for (const resolve of resolvers.splice(0)) resolve(list);
  await vi.waitFor(() => expect(calls).toHaveLength(8));
  for (const resolve of resolvers.splice(0)) resolve(list);
  await vi.waitFor(() => expect(calls).toHaveLength(9));
  resolvers.shift()!(list);
  const result = await pending;
  expect(
    result!
      .slice(9)
      .filter((row) => row.video)
      .map((row) => row.album?.reference),
  ).toEqual(albums.flatMap((a) => [a.reference, a.reference]));
  calls.length = 0;
  const retired = readTagSelection(
    { ...picked, reference: "artist:@phemios/local/artist" },
    owner,
    albums,
    [],
    1,
    () => current,
    true,
    read,
  );
  await vi.waitFor(() => expect(calls).toHaveLength(4));
  current = false;
  for (const resolve of resolvers.splice(0)) resolve(list);
  expect(await retired).toBeUndefined();
  expect(calls).toHaveLength(4);
});

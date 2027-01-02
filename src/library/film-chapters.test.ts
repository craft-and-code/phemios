import { expect, it, vi } from "vitest";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn(), getRuntimeInfo: vi.fn() }));
import { getRuntimeInfo, requestAede } from "../platform/desktop";
import { parseFilms, readFilms, splitFilm } from "./film-chapters";
import type { AccountSession } from "./server";

const reference = "release:@phemios/local/concert";
const film = {
  reference: "track:@phemios/local/concert.mkv",
  name: "concert.mkv",
  chapters: 22,
  named: 21,
  split: false,
  listed: false,
  personal: true,
};
const owner = { account: { role: "admin" } } as AccountSession;

it("reads each film and accepts an album without any", () => {
  expect(parseFilms({ reference, items: [film] }, reference)).toEqual([film]);
  expect(parseFilms({ reference, items: [] }, reference)).toEqual([]);
});

it("refuses an answer about something else or with unusable facts", () => {
  for (const raw of [
    null,
    { reference: "release:other", items: [] },
    { reference },
    ...[
      { reference: "release:a" },
      { name: null },
      { chapters: -1 },
      { named: 23 },
      { split: 1 },
      { listed: null },
      { personal: undefined },
    ].map((change) => ({ reference, items: [{ ...film, ...change }] })),
  ])
    expect(() => parseFilms(raw, reference)).toThrow();
});

it("asks nothing of an Aède without film chapters", async () => {
  vi.mocked(getRuntimeInfo).mockResolvedValue({ capabilities: ["film_chapters_v1"] } as never);
  vi.mocked(requestAede).mockReset().mockResolvedValue({ capabilities: [] });
  await expect(readFilms(reference, owner)).rejects.toThrow();
  expect(requestAede).toHaveBeenCalledTimes(1);
});

it("sends one choice about one film", async () => {
  vi.mocked(requestAede).mockReset().mockResolvedValue({ saved: true, scan_required: true });
  await expect(splitFilm(film, true, owner)).resolves.toBe(true);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/admin/v1/library-tools/film-chapters",
    {},
    "POST",
    { reference: film.reference, split: true },
    "local",
    owner,
  );
  vi.mocked(requestAede).mockResolvedValue({ saved: true });
  await expect(splitFilm(film, true, owner)).rejects.toThrow();
});

import { expect, it, vi } from "vitest";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn(), getRuntimeInfo: vi.fn() }));
import { requestAede } from "../platform/desktop";
import { discNameTooLong, discYearInvalid, parseDiscNames, saveDiscNames } from "./disc-names";
import type { AccountSession } from "./server";

const reference = "release:@phemios/local/disc";
const answer = () => ({
  reference,
  shown: "EXAMPLE_DISC",
  album: null,
  artist: "Northern Ensemble",
  year: "1998",
  items: [
    {
      reference: "track:a",
      disc: 1,
      number: 1,
      duration_ms: 10,
      shown: "Overture",
      title: "Overture",
    },
    {
      reference: "track:b",
      disc: null,
      number: null,
      duration_ms: null,
      shown: "Track 2",
      title: null,
    },
  ],
});
const owner = { account: { role: "admin" } } as AccountSession;

it("separates entered names from the reading of the disc", () => {
  const names = parseDiscNames(answer(), reference);
  expect(names).toMatchObject({ album: "", artist: "Northern Ensemble", shown: "EXAMPLE_DISC" });
  expect(names.tracks.map((track) => [track.shown, track.title])).toEqual([
    ["", "Overture"],
    ["Track 2", ""],
  ]);
});

it("does not present an entered name as the reading of the disc", () => {
  const named = { ...answer(), shown: "Shoreline Live", album: "Shoreline Live" };
  expect(parseDiscNames(named, reference)).toMatchObject({ album: "Shoreline Live", shown: "" });
});

it("refuses an answer about another album or with unusable tracks", () => {
  expect(() => parseDiscNames(answer(), "release:other")).toThrow();
  const change = (item: object) => {
    const raw = answer();
    return { ...raw, items: [{ ...raw.items[0], ...item }] };
  };
  for (const raw of [
    null,
    { ...answer(), items: [] },
    { ...answer(), album: 3 },
    { ...answer(), items: [answer().items[0], answer().items[0]] },
    change({ reference: "release:a" }),
    change({ number: -1 }),
    change({ title: 5 }),
  ])
    expect(() => parseDiscNames(raw, reference)).toThrow();
});

it("sends every track so that Aède can recognise an outdated form", async () => {
  vi.mocked(requestAede).mockResolvedValue({ saved: true, scan_required: true });
  const names = parseDiscNames(answer(), reference);
  await expect(saveDiscNames(names, owner)).resolves.toBe(true);
  expect(requestAede).toHaveBeenCalledWith(
    "/api/admin/v1/library-tools/disc-names",
    {},
    "POST",
    {
      reference,
      album: "",
      artist: "Northern Ensemble",
      year: "1998",
      titles: [
        { reference: "track:a", title: "Overture" },
        { reference: "track:b", title: "" },
      ],
    },
    "local",
    owner,
  );
  vi.mocked(requestAede).mockResolvedValue({ saved: true });
  await expect(saveDiscNames(names, owner)).rejects.toThrow();
});

it("measures a name in bytes, as Aède does", () => {
  const names = parseDiscNames(answer(), reference);
  expect(discNameTooLong({ ...names, album: "é".repeat(256) })).toBe(false);
  expect(discNameTooLong({ ...names, album: "é".repeat(257) })).toBe(true);
});

it("accepts only a four-digit year or none", () => {
  const names = parseDiscNames(answer(), reference);
  expect(names.year).toBe("1998");
  for (const year of ["", " 1998 ", "2024"])
    expect(discYearInvalid({ ...names, year })).toBe(false);
  for (const year of ["98", "0998", "19980", "MCMX"])
    expect(discYearInvalid({ ...names, year })).toBe(true);
});

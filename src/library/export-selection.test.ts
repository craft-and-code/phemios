import { expect, it, vi } from "vitest";
import { requestAede } from "../platform/desktop";
import { readExportSelection } from "./export-selection";
import type { PlayableSelection } from "./playback-selection";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const owner = {
  server: "https://example.org",
  account: { id: "one", username: "one", role: "user" },
};
const rows = Array.from({ length: 11 }, (_, i): PlayableSelection => ({
  reference: `track:@phemios/local/${i}`,
  title: `Track ${i}`,
  album: null,
  artist: "Artist",
  number: i + 1,
  albumTotal: 11,
}));
it("displays eight admitted tracks while retaining all eleven originals for the explicit override", async () => {
  vi.mocked(requestAede).mockResolvedValueOnce({
    items: rows.slice(0, 8).map((row) => ({ reference: row.reference })),
    omitted_references: rows.slice(8).map((row) => row.reference),
  });
  expect(
    await readExportSelection(
      rows,
      false,
      () => owner,
      () => true,
    ),
  ).toEqual(rows.slice(0, 8));
  expect(rows).toHaveLength(11);
  vi.mocked(requestAede).mockResolvedValueOnce({
    items: rows.map((row) => ({ reference: row.reference })),
    omitted_references: [],
  });
  expect(
    await readExportSelection(
      rows,
      true,
      () => owner,
      () => true,
    ),
  ).toEqual(rows);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/exports/plan",
    {},
    "POST",
    { references: rows.map((row) => row.reference), omit_hidden: false },
    "local",
    owner,
  );
});
it("never publishes a late export partition after its owner has retired", async () => {
  let current = true;
  vi.mocked(requestAede).mockImplementationOnce(async () => {
    current = false;
    return { items: [], omitted_references: rows.map((row) => row.reference) };
  });
  expect(
    await readExportSelection(
      rows,
      false,
      () => owner,
      () => current,
    ),
  ).toBeUndefined();
});

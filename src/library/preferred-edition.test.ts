import { expect, it, vi } from "vitest";
import {
  parsePreferredEdition,
  editionChoices,
  readPreferredEdition,
  savePreferredEdition,
} from "./preferred-edition";
import { requestAede } from "../platform/desktop";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const reference = "release:@phemios/local/edition-a";
const preferred = "release:@phemios/local/edition-b";
const item = (ref: string) => ({
  reference: ref,
  title: "Horizons",
  date: "1991",
  media: "CD",
  catalog_number: null,
});
const document = { reference, preferred, items: [item(reference), item(preferred)] };
it("accepts the source-owned group and keeps indistinguishable metadata choices readable", () => {
  expect(parsePreferredEdition(document, reference)).toEqual(document);
  const conflicted = { ...document, preferred: null, conflict: true };
  expect(parsePreferredEdition(conflicted, reference)).toEqual(conflicted);
  const options = editionChoices(document);
  expect(options).toHaveLength(3);
  expect(new Set(options.map((row) => row.label)).size).toBe(3);
  const disks = {
    ...document,
    items: [
      item("release:@phemios/local/disk-a/Artist/Album"),
      item("release:@phemios/local/disk-b/Artist/Album"),
    ],
  };
  expect(new Set(editionChoices(disks).map((row) => row.label)).size).toBe(3);
  for (const value of [
    { ...document, preferred: "release:foreign" },
    { ...document, items: [item(reference), item(reference)] },
    { ...document, items: [item(reference), item("release:foreign")] },
    { ...document, preferred: undefined },
    { ...document, conflict: "true" },
    { ...document, conflict: true },
  ])
    expect(() => parsePreferredEdition(value, reference)).toThrow();
});
it("reads and saves only through the captured source and owner, leaving older engines untouched", async () => {
  const owner = {
    server: "https://example.invalid",
    account: { id: "alice", username: "alice", role: "user" },
  };
  vi.mocked(requestAede).mockResolvedValueOnce({ capabilities: [] });
  expect(await readPreferredEdition(reference, owner)).toBeUndefined();
  expect(requestAede).toHaveBeenCalledOnce();
  const current = { ...owner };
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["preferred_album_editions"] })
    .mockResolvedValue(document);
  expect(await readPreferredEdition(reference, current)).toEqual(document);
  await savePreferredEdition(reference, preferred, current);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/me/v1/preferred-edition",
    { ref: reference },
    "PUT",
    { preferred },
    "local",
    current,
  );
});

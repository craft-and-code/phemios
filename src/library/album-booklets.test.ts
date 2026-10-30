import { beforeEach, expect, it, vi } from "vitest";
import { albumBooklets, decodeAlbumBooklets } from "./album-booklets";
import { requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const reference = "release:@phemios/local/fictional";
const owner: AccountSession = {
  server: "http://localhost:1",
  account: { id: "fictional", username: "reader", role: "user" },
  nativeSession: "original",
};
const item = { id: "1234567890abcdef", name: "Digital Booklet.pdf", bytes: 256 };
beforeEach(() => {
  vi.mocked(requestAede).mockReset();
});
it("keeps native document actions on the selected source and original account", async () => {
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["album_booklets"] })
    .mockResolvedValueOnce({ release: reference, items: [item] });
  expect(await albumBooklets(reference, { owner, current: () => true })).toEqual([item]);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/v1/booklets",
    { ref: reference },
    "GET",
    null,
    "local",
    owner,
  );
});
it("offers no action on an older engine and never probes its absent document endpoint", async () => {
  vi.mocked(requestAede).mockResolvedValue({ capabilities: [] });
  expect(await albumBooklets(reference, { owner, current: () => true })).toEqual([]);
  expect(requestAede).toHaveBeenCalledTimes(1);
});
it("retires a logout both before dispatch and while reading the listing", async () => {
  expect(await albumBooklets(reference, { owner, current: () => false })).toEqual([]);
  expect(requestAede).not.toHaveBeenCalled();
  let current = true;
  vi.mocked(requestAede)
    .mockResolvedValueOnce({ capabilities: ["album_booklets"] })
    .mockImplementationOnce(async () => {
      current = false;
      return { release: reference, items: [item] };
    });
  expect(await albumBooklets(reference, { owner, current: () => current })).toEqual([]);
});
it("rejects wrong albums, duplicate or path identities, invalid sizes and malformed listings", () => {
  for (const value of [
    null,
    { release: "release:another", items: [item] },
    { release: reference, items: [item, item] },
    { release: reference, items: [{ ...item, id: "../../private.pdf" }] },
    { release: reference, items: [{ ...item, bytes: -1 }] },
    { release: reference, items: [{ ...item, name: "document.exe" }] },
    { release: reference, items: Array.from({ length: 33 }, () => item) },
  ])
    expect(() => decodeAlbumBooklets(value, reference)).toThrow();
  expect(decodeAlbumBooklets({ release: reference, items: [] }, reference)).toEqual([]);
});
it("keeps service failures visible", async () => {
  vi.mocked(requestAede).mockRejectedValue(new Error("Service unavailable"));
  await expect(albumBooklets(reference, { owner, current: () => true })).rejects.toThrow(
    "Service unavailable",
  );
});

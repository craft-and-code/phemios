import { expect, it, vi } from "vitest";
import * as desktop from "../platform/desktop";
import { mountLibrary } from "./context-test-fixtures";
vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});
const first = "artist:@phemios/server/one",
  second = "artist:@phemios/server/two";
async function ready() {
  vi.stubGlobal(
    "Image",
    class {
      src = "";
    },
  );
  const artwork = vi
    .spyOn(desktop, "artworkAede")
    .mockResolvedValue(new Uint8Array([137, 80, 78, 71]).buffer);
  const clear = vi
    .spyOn(desktop, "manageImageCache")
    .mockResolvedValue({ usedBytes: 4, limitMib: 1024, maxMib: 65536 });
  vi.mocked(desktop.syncAede).mockResolvedValue({
    server: "https://fixture.example",
    accountId: "fixture-admin",
    scannedAt: 1,
    artists: [first, second].map((reference, i) => ({
      reference,
      name: `Artist ${i}`,
      genre: "",
      country: null,
      biography: "",
      artwork: true,
      media: { portrait: true, banner: false, background: false },
    })),
    albums: [],
  });
  const library = mountLibrary();
  await library.connect("https://fixture.example", "fixture-admin", "fixture");
  await vi.waitFor(() => expect(library.image(second, "portrait")).toBeTruthy());
  return { library, artwork, clear };
}
it("evicts only the chosen artist from memory and permits a fresh read without restarting", async () => {
  const { library, artwork, clear } = await ready();
  const old = library.image(first, "portrait"),
    other = library.image(second, "portrait");
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  await library.refreshArtistImages(first);
  expect(clear).toHaveBeenCalledExactlyOnceWith({ kind: "refresh_artist", reference: first });
  expect(library.image(first, "portrait")).toBeUndefined();
  expect(library.image(second, "portrait")).toBe(other);
  expect(revoke).toHaveBeenCalledWith(old);
  expect(revoke).not.toHaveBeenCalledWith(other);
  await library.warmImage(first, "portrait");
  expect(library.image(first, "portrait")).toBeTruthy();
  expect(library.image(first, "portrait")).not.toBe(old);
  expect(artwork).toHaveBeenCalledTimes(3);
});
it("retires a pending image read so it cannot replace the refreshed image", async () => {
  const { library, artwork } = await ready();
  await library.refreshArtistImages(first);
  let finish!: (bytes: ArrayBuffer) => void;
  artwork.mockImplementationOnce(
    async () =>
      new Promise<ArrayBuffer>((resolve) => {
        finish = resolve;
      }),
  );
  const stale = library.warmImage(first, "portrait");
  await library.refreshArtistImages(first);
  await library.warmImage(first, "portrait");
  const current = library.image(first, "portrait");
  finish(new Uint8Array([137, 80, 78, 71]).buffer);
  await stale;
  expect(library.image(first, "portrait")).toBe(current);
});
it("preserves resident images if clearing the disk cache fails", async () => {
  const { library, clear } = await ready();
  const old = library.image(first, "portrait");
  clear.mockRejectedValueOnce(new Error("Cache inaccessible"));
  await expect(library.refreshArtistImages(first)).rejects.toThrow("Cache inaccessible");
  expect(library.image(first, "portrait")).toBe(old);
});

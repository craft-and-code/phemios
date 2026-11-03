import { expect, it, vi } from "vitest";
import { createRadioLogoLoader, radioLogoType } from "./logo-loader";
it("deduplicates public UUIDs and admits at most four simultaneous image reads", async () => {
  const releases: (() => void)[] = [];
  const read = vi.fn(
    () =>
      new Promise<ArrayBuffer>((resolve) =>
        releases.push(() => resolve(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer)),
      ),
  );
  const load = createRadioLogoLoader(read);
  const first = load("one"),
    same = load("one");
  const pending = [first, ...["two", "three", "four", "five"].map(load)];
  expect(same).toBe(first);
  await Promise.resolve();
  expect(read).toHaveBeenCalledTimes(4);
  releases.shift()!();
  await first;
  for (let i = 0; i < 8; i++) await Promise.resolve();
  expect(read).toHaveBeenCalledTimes(5);
  for (const done of releases) done();
  await Promise.all(pending);
  expect(await load("one")).toBe(await first);
});
it("rejects oversized bodies and retries failures without retaining active HTML or SVG", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(new ArrayBuffer(256 * 1024 + 1))
    .mockResolvedValue(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer);
  const load = createRadioLogoLoader(read);
  await expect(load("large")).rejects.toThrow();
  await expect(load("large")).resolves.toHaveProperty("byteLength", 8);
  for (const text of ["<html>...</html>", "<svg></svg>"])
    expect(radioLogoType(new TextEncoder().encode(text).buffer)).toBeUndefined();
  expect(radioLogoType(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer)).toBe("image/png");
});

it("does not cache an HTML error page as a successful station logo", async () => {
  const png = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]).buffer;
  const read = vi
    .fn()
    .mockResolvedValueOnce(new TextEncoder().encode("<html>unavailable</html>").buffer)
    .mockResolvedValueOnce(png);
  const load = createRadioLogoLoader(read);
  await expect(load("station")).rejects.toThrow();
  await expect(load("station")).resolves.toBe(png);
  expect(read).toHaveBeenCalledTimes(2);
});

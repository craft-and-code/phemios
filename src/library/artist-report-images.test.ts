import { expect, it, vi } from "vitest";
import { readArtistReportImages } from "./artist-report-images";
import { reportFixture } from "./artist-report.test-fixtures";
import type { AccountSession } from "./server";
const owner = { nativeSession: "held" } as AccountSession;
it("reads advertised images only and retains the initiating native session on every request", async () => {
  const report = structuredClone(reportFixture);
  report.artist.media = { portrait: true, background: false, banner: false };
  report.albums = [{ ...report.albums[0]!, cover: true }];
  const read = vi.fn(async () => new Uint8Array([1, 2]).buffer);
  const images = await readArtistReportImages(report, owner, () => true, read);
  expect(read.mock.calls).toEqual([
    [report.artist.reference, "portrait", "held"],
    [report.albums[0]!.reference, "cover", "held"],
  ]);
  expect(images).toHaveLength(2);
});
it("does not proceed to another image after an account is retired", async () => {
  const report = structuredClone(reportFixture);
  report.artist.media = { portrait: true, background: true, banner: true };
  let current = true;
  const read = vi.fn(async () => {
    current = false;
    return new ArrayBuffer(1);
  });
  await expect(readArtistReportImages(report, owner, () => current, read)).rejects.toThrow(
    "compte",
  );
  expect(read).toHaveBeenCalledOnce();
});

it("does not silently stop at twelve album covers before online illustrations can be added", async () => {
  const report = structuredClone(reportFixture);
  report.albums = Array.from({ length: 18 }, (_, i) => ({
    ...report.albums[0]!,
    reference: `release:${i}`,
    cover: true,
  }));
  const read = vi.fn(async () => new Uint8Array([1, 2]).buffer);
  const images = await readArtistReportImages(report, owner, () => true, read);
  expect(images).toHaveLength(18);
});

import { expect, it, vi } from "vitest";
import { appendArtistReportMissingCovers } from "./artist-report-missing-covers";
import { reportFixture } from "./artist-report.test-fixtures";
import { missingAlbum } from "./missing";
import type { AccountSession } from "./server";
import type { ArtistReportImage } from "./artist-report-editions";
const owner = { nativeSession: "held", account: { role: "user" } } as AccountSession;
it("acquires exact missing group art through Aède with the held session and preserves attribution", async () => {
  const report = structuredClone(reportFixture),
    images: ArtistReportImage[] = [];
  const read = vi.fn(async () => new Uint8Array([0xff, 0xd8, 0xff]).buffer);
  await appendArtistReportMissingCovers(report, owner, () => true, true, images, read);
  expect(read).toHaveBeenCalledExactlyOnceWith(
    report.missing[0]!.artist,
    report.missing[0]!.release_group,
    true,
    "held",
  );
  expect(images[0]?.reference).toBe(missingAlbum(report.missing[0]!).reference);
  expect(report.imageCredits?.[0]?.source).toBe(
    `https://coverartarchive.org/release-group/${report.missing[0]!.release_group}`,
  );
  expect(report.imageNotice).toContain("1 sur 1");
});
it("uses only cached art with the Internet option off or for an auditor", async () => {
  const read = vi.fn(
    async (_artist: string, _group: string, _download: boolean) => new ArrayBuffer(0),
  );
  for (const [online, role] of [
    [false, "user"],
    [true, "auditor"],
  ] as const) {
    await appendArtistReportMissingCovers(
      structuredClone(reportFixture),
      { ...owner, account: { ...owner.account, role } },
      () => true,
      online,
      [],
      read,
    );
  }
  expect(read.mock.calls.map((call) => call[2])).toEqual([false, false]);
});
it("never retains a cover after login retirement and stops a shared archive failure after one request", async () => {
  const report = structuredClone(reportFixture);
  report.missing = [
    report.missing[0]!,
    { ...report.missing[0]!, release_group: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa" },
  ];
  let current = true;
  const read = vi.fn(async () => {
    current = false;
    return new Uint8Array([1]).buffer;
  });
  const images: ArtistReportImage[] = [];
  await expect(
    appendArtistReportMissingCovers(report, owner, () => current, true, images, read),
  ).rejects.toThrow("compte");
  expect(images).toHaveLength(0);
  const unavailable = vi.fn(async () => {
    throw Error("Archive indisponible");
  });
  await appendArtistReportMissingCovers(report, owner, () => true, true, images, unavailable);
  expect(unavailable).toHaveBeenCalledOnce();
  expect(report.imageNotice).toContain("0 sur 2");
});

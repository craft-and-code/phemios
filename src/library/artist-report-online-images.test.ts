import { expect, it, vi, beforeEach } from "vitest";
import { readArtistReportOnlineImages } from "./artist-report-online-images";
import { artistReportPhotos } from "../platform/desktop";
import { reportFixture } from "./artist-report.test-fixtures";
import { changeLanguage, locale } from "../i18n";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ artistReportPhotos: vi.fn() }));
const owner = { nativeSession: "captured", account: { role: "user" } } as AccountSession;
beforeEach(() => vi.resetAllMocks());
it("retains online credits and passes only the known biography identity under the captured login", async () => {
  const report = structuredClone(reportFixture);
  vi.mocked(artistReportPhotos).mockResolvedValue({
    photos: [
      {
        kind: "background",
        source: "https://commons.wikimedia.org/wiki/File:Example.jpg",
        credit: "Photo author",
        licence: "CC BY 4.0",
        base64: btoa("image bytes"),
      },
    ],
    warnings: [],
  });
  const images = await readArtistReportOnlineImages(report, owner, () => true);
  expect(artistReportPhotos).toHaveBeenCalledExactlyOnceWith(report.artist.reference, owner, {
    language: "fr",
    title: "Fictional artist",
  });
  expect(images).toHaveLength(1);
  expect(report.imageCredits?.[0]?.credit).toBe("Photo author");
});
it("keeps a visible explanation for an unavailable service and never publishes a retired result", async () => {
  const report = structuredClone(reportFixture);
  vi.mocked(artistReportPhotos).mockRejectedValue(Error("Service indisponible"));
  expect(await readArtistReportOnlineImages(report, owner, () => true)).toEqual([]);
  expect(report.imageNotice).toBe("Service indisponible");
  let finish!: (value: unknown) => void;
  let current = true;
  vi.mocked(artistReportPhotos).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const request = readArtistReportOnlineImages(
    structuredClone(reportFixture),
    owner,
    () => current,
  );
  current = false;
  finish({ photos: [], warnings: [] });
  await expect(request).rejects.toThrow("compte");
});
it("rejects arbitrary attribution hosts and oversized payloads before decoding image bytes", async () => {
  vi.mocked(artistReportPhotos).mockResolvedValue({
    photos: [
      {
        kind: "background",
        source: "https://example.org/secret",
        credit: "Author",
        licence: "CC BY",
        base64: "",
      },
    ],
  });
  const report = structuredClone(reportFixture);
  expect(await readArtistReportOnlineImages(report, owner, () => true)).toEqual([]);
  expect(report.imageNotice).toContain("invalide");
});

it("admits six distinct online photographs instead of discarding a larger gallery", async () => {
  vi.mocked(artistReportPhotos).mockResolvedValue({
    photos: Array.from({ length: 6 }, (_, i) => ({
      kind: "background",
      source: `https://commons.wikimedia.org/wiki/File:Photo${i}.jpg`,
      credit: "Photographer",
      licence: "CC BY 4.0",
      base64: btoa(`photo ${i}`),
    })),
    warnings: [],
  });
  expect(
    await readArtistReportOnlineImages(structuredClone(reportFixture), owner, () => true),
  ).toHaveLength(6);
});

it("keeps a missing native image capability visible instead of silently creating a photo-less export", async () => {
  vi.mocked(artistReportPhotos).mockRejectedValue(
    Object.assign(Error("Restart required"), { name: "ArtistReportImagesUnsupported" }),
  );
  await expect(
    readArtistReportOnlineImages(structuredClone(reportFixture), owner, () => true),
  ).rejects.toThrow("Restart required");
});

it("translates native provider warnings in an English export", async () => {
  const previous = locale();
  changeLanguage("en");
  try {
    vi.mocked(artistReportPhotos).mockResolvedValue({
      photos: [],
      warnings: ["FanArt.tv indisponible.", "Wikimedia Commons indisponible."],
    });
    const report = structuredClone(reportFixture);
    await readArtistReportOnlineImages(report, owner, () => true);
    expect(report.imageNotice).toContain("FanArt.tv unavailable.");
    expect(report.imageNotice).toContain("Wikimedia Commons unavailable.");
    expect(report.imageNotice).not.toContain("indisponible");
  } finally {
    changeLanguage(previous);
  }
});

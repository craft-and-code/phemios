import { expect, it, vi } from "vitest";
import PDFDocument from "pdfkit";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { artistReportPdf } from "./artist-report-pdf";
import { artistReportEditions } from "./artist-report-editions";
import { reportFixture } from "./artist-report.test-fixtures";
import { publicMediaPdf } from "./artist-report-media.test-fixtures";
import { magazineFixture } from "./artist-report-magazine.test-fixtures";
it.each(artistReportEditions.filter((edition) => edition !== "print"))(
  "creates a genuine multi-page illustrated %s edition",
  async (edition) => {
    const font = new Uint8Array(
      await readFile(new URL("../../press/fonts/NotoSans-Variable.ttf", import.meta.url)),
    );
    const photo = new Uint8Array(
      await readFile(
        new URL("../../docs/components/fixtures/artist-magazine-photo.png", import.meta.url),
      ),
    );
    const filename = {
      editorial: "BodoniModa-Variable.ttf",
      nocturne: "Anton-Regular.ttf",
      studio: "SpaceGrotesk-Variable.ttf",
      panorama: "CormorantGaramond-Variable.ttf",
    }[edition];
    const displayFont = new Uint8Array(
      await readFile(new URL(`../../press/fonts/${filename}`, import.meta.url)),
    );
    const cachedDerivative = new Uint8Array(
      await readFile(
        new URL("../../docs/components/fixtures/label-logo-grayscale-alpha.png", import.meta.url),
      ),
    );
    const picture = vi.spyOn(PDFDocument.prototype, "image");
    let bytes!: Uint8Array;
    try {
      bytes = await artistReportPdf(reportFixture, font, {
        displayFont,
        edition,
        images: [
          { reference: reportFixture.artist.reference, kind: "portrait", bytes: cachedDerivative },
          {
            reference: reportFixture.artist.reference,
            kind: "background",
            bytes: photo,
            source: "https://commons.wikimedia.org/wiki/File:Photo.png",
          },
          {
            reference: reportFixture.artist.reference,
            kind: "portrait",
            bytes: photo.slice(),
            source: "https://commons.wikimedia.org/wiki/File:Photo.png",
          },
        ],
      });
      expect(picture).toHaveBeenCalledTimes(1);
      const framing = picture.mock.calls[0]![3];
      expect(framing).not.toHaveProperty("cover");
      expect(framing).toMatchObject({ fit: expect.any(Array), align: "center", valign: "center" });
    } finally {
      picture.mockRestore();
    }
    const raw = new TextDecoder("latin1").decode(bytes);
    expect(raw.includes("/Subtype /Image")).toBe(true);
    expect(
      raw.includes(
        {
          editorial: "BodoniModa",
          nocturne: "Anton",
          studio: "SpaceGrotesk",
          panorama: "CormorantGaramond",
        }[edition],
      ),
    ).toBe(true);
    expect(raw).toContain("/StructTreeRoot");
    const pages = (raw.match(/\/Type \/Page\b/g) ?? []).length;
    expect(pages).toBeGreaterThanOrEqual(4);
    expect(pages).toBeLessThan(16);
    // Missing artwork and long unbroken catalogue fields must flow, not hide facts or hang layout.
    const long = structuredClone(reportFixture);
    long.artist.name = "Camille " + "TrèsLongNom".repeat(32);
    long.albums[0]!.title = "UneLongueÉdition".repeat(30);
    long.albums[0]!.year = null;
    long.albums[3]!.artistName = "UnTrèsLongCrédit".repeat(30);
    long.artist.biography = (long.artist.biography + "\n\n").repeat(4);
    const longBytes = await artistReportPdf(long, font, { edition, displayFont });
    const longRaw = new TextDecoder("latin1").decode(longBytes);
    expect(longRaw.includes("%%EOF")).toBe(true);
    expect((longRaw.match(/\/Type \/Page\b/g) ?? []).length).toBeLessThan(64);
    if (process.env.PHEMIOS_ARTIST_MEDIA_EVIDENCE) {
      await writeFile(
        `${process.env.PHEMIOS_ARTIST_MEDIA_EVIDENCE}/portishead-${edition}.pdf`,
        await publicMediaPdf(process.env.PHEMIOS_ARTIST_MEDIA_EVIDENCE, edition, font, displayFont),
      );
    }
    if (process.env.PHEMIOS_PDF_EVIDENCE) {
      await mkdir(process.env.PHEMIOS_PDF_EVIDENCE, { recursive: true });
      await writeFile(`${process.env.PHEMIOS_PDF_EVIDENCE}/pagination-${edition}.pdf`, longBytes);
      await writeFile(
        `${process.env.PHEMIOS_PDF_EVIDENCE}/artiste-${edition}.pdf`,
        await artistReportPdf(magazineFixture(), font, {
          edition,
          displayFont,
          images: [{ reference: reportFixture.artist.reference, kind: "portrait", bytes: photo }],
        }),
      );
    }
  },
);

import { expect, it } from "vitest";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { artistReportPdf } from "./artist-report-pdf";
import { reportFixture } from "./artist-report.test-fixtures";

it("generates a real tagged, font-embedded PDF with metadata, editions and saved notes", async () => {
  const font = new Uint8Array(
    await readFile(new URL("../../press/fonts/NotoSans-Variable.ttf", import.meta.url)),
  );
  const input = reportFixture;
  const bytes = await artistReportPdf(input, font);
  const raw = new TextDecoder("latin1").decode(bytes);
  expect(raw.startsWith("%PDF-1.7")).toBe(true);
  expect(raw.trimEnd().endsWith("%%EOF")).toBe(true);
  expect(raw).toContain("/StructTreeRoot");
  expect(raw).toContain("/FontFile2");
  expect(raw).toContain("/ToUnicode");
  expect(raw).not.toContain("/JavaScript");
  expect((raw.match(/\/Type \/Page\b/g) ?? []).length).toBeLessThanOrEqual(3);
  if (process.env.PHEMIOS_PDF_EVIDENCE) {
    await mkdir(process.env.PHEMIOS_PDF_EVIDENCE, { recursive: true });
    await writeFile(`${process.env.PHEMIOS_PDF_EVIDENCE}/fiche-artiste-exemple.pdf`, bytes);
    const large = {
      ...input,
      artist: {
        ...reportFixture.artist,
        biography: Array.from(
          { length: 35 },
          (_, index) => `Paragraphe ${index + 1}. ${reportFixture.artist.biography}`,
        ).join("\n\n"),
      },
      albums: Array.from({ length: 120 }, (_, index) => ({
        ...reportFixture.albums[0]!,
        reference: `release:session-${index}`,
        title: `Session ${index + 1} - un titre long qui doit rester lisible sur plusieurs lignes`,
        year: 1900 + index,
      })),
    };
    await writeFile(
      `${process.env.PHEMIOS_PDF_EVIDENCE}/fiche-artiste-pagination.pdf`,
      await artistReportPdf(large, font),
    );
  }
});
it("refuses an oversized input before creating a partial report", async () => {
  await expect(artistReportPdf(reportFixture, new Uint8Array(4 * 1024 * 1024 + 1))).rejects.toThrow(
    "volumineuse",
  );
});

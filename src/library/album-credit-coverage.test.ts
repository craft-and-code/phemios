import { expect, it } from "vitest";
import { parseAlbumCreditCoverage } from "./album-credit-coverage";

it("keeps absent legacy coverage distinct from zero and refuses a broken partition", () => {
  const reference = "release:test";
  expect(parseAlbumCreditCoverage({ reference, edition: {} }, reference)).toBeUndefined();
  const credit_coverage = {
    edition_status: "waiting",
    manual_edition_credits: 1,
    recordings: { total: 0, credited: 0, empty: 0, waiting: 0, untrusted: 0, unidentified: 0 },
  };
  const row = { reference, edition: { credit_coverage } };
  expect(parseAlbumCreditCoverage(row, reference)).toMatchObject({
    total: 0,
    status: "waiting",
    manual: 1,
  });
  credit_coverage.recordings.waiting = 1;
  expect(() => parseAlbumCreditCoverage(row, reference)).toThrow();
});

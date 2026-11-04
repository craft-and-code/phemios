import { afterEach, expect, it } from "vitest";
import { changeLanguage } from "../i18n";
import { parseReleaseCategory, releaseCategoryLabel, releaseCategoryDetail } from "./release-types";
afterEach(() => changeLanguage("fr"));
it("keeps explicit primary types and leaves missing types unlabelled on a card", () => {
  expect(parseReleaseCategory("ep")).toBe("ep");
  expect(releaseCategoryDetail("ep")).toBe("EP");
  expect(releaseCategoryDetail(undefined)).toBe("");
  expect(releaseCategoryDetail("unknown")).toBe("");
  expect(releaseCategoryDetail("album")).toBe("");
});
it("translates plural filter names separately from a publication badge", () => {
  changeLanguage("en");
  expect(releaseCategoryLabel("soundtrack")).toBe("Soundtracks");
  expect(releaseCategoryDetail("soundtrack")).toBe("Soundtrack");
  expect(releaseCategoryLabel("unknown")).toBe("Unspecified type");
});

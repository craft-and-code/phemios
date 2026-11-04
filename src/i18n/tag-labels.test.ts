import { expect, it } from "vitest";
import { translate } from "./index";
import { menuLabel } from "../navigation/menu-preferences";
it("uses Étiquettes in French and retains Tags in English", () => {
  expect(translate("fr", "Étiquettes")).toBe("Étiquettes");
  expect(translate("en", "Étiquettes")).toBe("Tags");
  expect(translate("fr", "Tags")).toBe("Étiquettes");
});
it("preserves actual tag values and explicit user menu names", () => {
  expect(translate("fr", "Retirer l’étiquette {0}", "Tags")).toBe("Retirer l’étiquette Tags");
  expect(menuLabel("tags", { order: [], hidden: [], labels: { tags: "Tags" } })).toBe("Tags");
});

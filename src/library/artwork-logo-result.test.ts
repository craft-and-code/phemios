import { expect, it } from "vitest";
import { discogsLogoMessage } from "./artwork-logo-result";
it("distinguishes an old engine, missing credentials and an unavailable or missing Discogs image", () => {
  expect(discogsLogoMessage(undefined, false)).toMatch(/redémarrez Aède/);
  expect(discogsLogoMessage("token_required", true)).toContain("Préférences → Sources externes");
  expect(discogsLogoMessage("unavailable", true)).toMatch(/réessayez/);
  expect(discogsLogoMessage("missing", true)).toMatch(/aucune image/);
  expect(discogsLogoMessage(undefined, true)).not.toMatch(/ajouté|affiché/);
});

it("explains that a refused Discogs login needs a personal token rather than a Consumer Key", () => {
  const message = discogsLogoMessage("authentication_required", true);
  expect(message).toContain("jeton personnel");
  expect(message).toContain("Consumer Key");
  expect(message).toContain("Préférences → Sources externes");
});

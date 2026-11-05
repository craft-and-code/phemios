import { expect, it } from "vitest";
import { podcastArtworkIndex } from "./podcast-artwork";
import { externalKey, podcastListening } from "./external-listening-model";
import { feed } from "../podcasts/test-fixtures";
it("matches anonymous listening totals to retained RSS covers without a directory request", async () => {
  const entry = { ...feed, image: "https://images.example.org/show.jpg" };
  const key = await externalKey(podcastListening(entry, { id: "episode" }));
  expect((await podcastArtworkIndex([entry])).get(key)).toBe(entry.image);
  expect((await podcastArtworkIndex([feed])).size).toBe(0);
});

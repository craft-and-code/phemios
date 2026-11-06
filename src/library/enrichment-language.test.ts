import { afterEach, expect, it, vi } from "vitest";
import { changeLanguage } from "../i18n";
import { requestAede } from "../platform/desktop";
import { enrichmentOptions, startSourceEnrichment } from "./enrichment";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
afterEach(() => {
  changeLanguage("fr");
  vi.resetAllMocks();
});
const preferences = {
  summaries: true,
  discography: false,
  covers: false,
  fanart: false,
  lyrics: false,
  discogs: false,
};
it.each(["fr", "en"] as const)(
  "sends the App's %s language to both enrichment sources",
  async (language) => {
    changeLanguage(language);
    const input = enrichmentOptions(preferences);
    for (const source of ["local", "server"] as const) {
      vi.mocked(requestAede)
        .mockResolvedValueOnce({ capabilities: ["fetch_musicbrainz_first"] })
        .mockResolvedValueOnce({ task_id: 7 });
      await startSourceEnrichment(source, input, () => true);
      expect(requestAede).toHaveBeenLastCalledWith(
        "/api/admin/v1/fetch",
        {},
        "POST",
        expect.objectContaining({ summaries: true, lang: language }),
        source,
      );
    }
  },
);
it("captures the submitting language even when the App changes language during admission", async () => {
  changeLanguage("fr");
  const input = enrichmentOptions(preferences);
  vi.mocked(requestAede)
    .mockImplementationOnce(async () => {
      changeLanguage("en");
      return { capabilities: ["fetch_musicbrainz_first"] };
    })
    .mockResolvedValueOnce({ task_id: 8 });
  await startSourceEnrichment("local", input, () => true);
  expect(requestAede).toHaveBeenLastCalledWith(
    "/api/admin/v1/fetch",
    {},
    "POST",
    expect.objectContaining({ lang: "fr" }),
    "local",
  );
});

it("requests discographies on the explicitly chosen source only when selected, independently from biographies", async () => {
  for (const source of ["local", "server"] as const) {
    const input = enrichmentOptions({ ...preferences, summaries: false, discography: true });
    expect(input).toMatchObject({ musicbrainz: true, discography: true, summaries: false });
    expect(input).not.toHaveProperty("lang");
    expect(requestAede).not.toHaveBeenCalled();
    vi.mocked(requestAede)
      .mockResolvedValueOnce({ capabilities: ["fetch_musicbrainz_first"] })
      .mockResolvedValueOnce({ task_id: 9 });
    await startSourceEnrichment(source, input, () => true);
    expect(requestAede).toHaveBeenLastCalledWith("/api/admin/v1/fetch", {}, "POST", input, source);
    vi.resetAllMocks();
  }
  expect(enrichmentOptions({ ...preferences, discography: false }).discography).toBe(false);
});

it("requests the credits pass only when explicitly selected", () => {
  expect(enrichmentOptions({ ...preferences, credits: true }).credits).toBe(true);
  expect(enrichmentOptions({ ...preferences, credits: false }).credits).toBeUndefined();
});

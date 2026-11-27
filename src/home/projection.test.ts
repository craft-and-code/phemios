import { afterEach, expect, it } from "vitest";
import { changeLanguage } from "../i18n";
import {
  emptyHomeData,
  homeDataFromStatistics,
  homeSummaryWithAccountFavourites,
  parseHomeStatistics,
} from "./projection";
import { homeStatisticsFixture } from "./projection-test-fixtures";
afterEach(() => changeLanguage("fr"));
it("projects shared counters without deriving durations, rankings, album completion or percentages", () => {
  const raw = homeStatisticsFixture("local");
  const data = homeDataFromStatistics(parseHomeStatistics(raw, "local"));
  expect(data.topAlbums.value?.[0]?.id).toBe("release:@phemios/local/one");
  expect(data.topAlbums.value?.[0]?.value).toContain("12");
  expect(data.topTracks.value?.[0]?.releaseReference).toBe("release:@phemios/local/one");
  expect(data.genres.value?.[0]?.value).not.toContain("%");
  expect(data.radios.value?.[0]).toMatchObject({
    id: "station-one",
    kind: "radio",
    playable: false,
    value: "0 h 1 min",
  });
  expect(data.podcasts.value?.[0]?.value).toBe("0 h 2 min");
  expect(data.completedAlbums.value?.items?.[0]?.subtitle).toContain("inconnue");
  expect(data.listeningTime.incomplete).toContain("création");
  expect(data.weather.status).toBe("unavailable");
  expect(data.personalSummary.value).toContainEqual({ label: "Listes de lecture M3U", value: "1" });
});
it("keeps zero known minima unavailable and distinguishes partial and unknown days", () => {
  const raw = homeStatisticsFixture();
  raw.duration = {
    ...raw.duration,
    recorded_native_ms: null,
    known_native_ms: 0,
    retained_native_ms: 0,
    coverage: "partial",
  };
  raw.coverage.native_duration_complete = false;
  raw.daily[0] = { ...raw.daily[0]!, coverage: "unknown" };
  raw.daily[1] = { ...raw.daily[1]!, coverage: "partial", native_ms: 45000, native_visits: 1 };
  const data = homeDataFromStatistics(parseHomeStatistics(raw, "server"));
  expect(data.listeningTime.status).toBe("unavailable");
  expect(data.listeningTime.value).toBeUndefined();
  expect(data.weeklyListening.value?.[0]?.amount).toBeUndefined();
  expect(data.weeklyListening.value?.[1]?.amount).toBe(45000);
  expect(data.weeklyListening.value?.[1]?.valueLabel).toContain("minimum");
  expect(data.weeklyListening.value?.[2]?.amount).toBe(0);
  expect(data.weeklyListening.incomplete).toBeTruthy();
});
it("uses the engine's cumulative completed total independently of its bounded recent list", () => {
  const raw = homeStatisticsFixture();
  raw.coverage.completed_album_count = 42;
  raw.personal_summary.completed_albums = 42;
  raw.completed_albums = Array.from({ length: 10 }, (_, i) => ({
    ...raw.completed_albums[0]!,
    reference: `release:${i}`,
  }));
  const data = homeDataFromStatistics(parseHomeStatistics(raw, "server"));
  expect(data.completedAlbums.value?.value).toBe("42");
  expect(data.completedAlbums.value?.items).toHaveLength(10);
});
it("refuses foreign identities, unsafe measurements, incoherent scopes and malformed daily calendars", () => {
  const variants: ((value: ReturnType<typeof homeStatisticsFixture>) => void)[] = [
    (value) => {
      value.top_tracks[0]!.reference = "track:@phemios/local/wrong";
    },
    (value) => {
      value.top_tracks[0]!.release = "release:@phemios/local/wrong";
    },
    (value) => {
      value.top_albums[0]!.reference = "artist:wrong";
    },
    (value) => {
      value.top_tracks[0]!.play_count = Number.MAX_SAFE_INTEGER + 1;
    },
    (value) => {
      value.duration.known_native_ms = NaN;
    },
    (value) => {
      value.coverage.native_duration_complete = false;
    },
    (value) => {
      value.daily[1]!.date = "2026-02-30";
    },
    (value) => {
      value.daily[1]!.date = "2026-01-05";
    },
    (value) => {
      value.daily[1]!.start_at += 1;
    },
    (value) => {
      value.daily.pop();
    },
    (value) => {
      value.daily[6]!.coverage = "not_started";
    },
    (value) => {
      value.external.client_declared = false;
    },
    (value) => {
      value.external.radios.push(value.external.radios[0]!);
    },
    (value) => {
      value.top_albums = Array.from({ length: 101 }, (_, i) => ({
        ...value.top_albums[0]!,
        reference: `release:${i}`,
      }));
    },
  ];
  for (const mutate of variants) {
    const raw = homeStatisticsFixture();
    mutate(raw);
    expect(() => parseHomeStatistics(raw, "server")).toThrow();
  }
  expect(() => parseHomeStatistics(homeStatisticsFixture(), "local")).toThrow();
});
it("reformats the same engine evidence after a language change and never fabricates ready empty states", () => {
  const parsed = parseHomeStatistics(homeStatisticsFixture(), "server");
  const french = homeDataFromStatistics(parsed).weeklyListening.value?.[0]?.label;
  changeLanguage("en");
  expect(homeDataFromStatistics(parsed).weeklyListening.value?.[0]?.label).not.toBe(french);
  for (const resource of Object.values(emptyHomeData("error", "offline"))) {
    expect(resource.status).toBe("error");
    expect(resource.value).toBeUndefined();
    expect(resource.message).toBe("offline");
  }
});

it("preserves an unknown zero legacy date instead of displaying 1 January 1970", () => {
  const raw = homeStatisticsFixture();
  raw.completed_albums[0]!.last_completed_track_at = 0;
  const data = homeDataFromStatistics(parseHomeStatistics(raw, "server"));
  expect(data.completedAlbums.value?.items?.[0]?.subtitle).toContain("inconnue");
});

it("keeps yesterday's unknown or partial duration explicit and projects a separate compilation", () => {
  const raw = homeStatisticsFixture();
  const expanded = {
    ...raw,
    last_compilation: {
      reference: "release:compilation",
      title: "Various",
      last_played_at: raw.generated_at - 10,
    },
  };
  expanded.daily[5] = { ...expanded.daily[5]!, coverage: "unknown", native_ms: 0 };
  let data = homeDataFromStatistics(parseHomeStatistics(expanded, "server"));
  expect(data.listeningTime.value?.secondary?.value).toContain("inconnue");
  expect(data.lastCompilation?.value?.title).toBe("Various");
  expanded.daily[5] = { ...expanded.daily[5]!, coverage: "partial", native_ms: 60000 };
  data = homeDataFromStatistics(parseHomeStatistics(expanded, "server"));
  expect(data.listeningTime.value?.secondary?.value).toBe("0 h 1 min");
  expect(data.listeningTime.value?.secondary?.detail).toContain("Minimum");
});

it("combines the engine's direct favourite total with collections and retains the rating mean in the personal dashboard", () => {
  const raw = {
    ...homeStatisticsFixture(),
    personal_summary: {
      ...homeStatisticsFixture().personal_summary,
      favourites: 3,
      favourite_artists: 2,
      favourite_albums: 0,
      average_rating: 3.5,
    },
  };
  const statistics = parseHomeStatistics(raw, "server");
  const base = homeDataFromStatistics(statistics).personalSummary;
  const summary = homeSummaryWithAccountFavourites(base, {
    annotatedCount: 3,
    radioCount: 4,
    collectionCount: 2,
  });
  expect(summary.value?.slice(0, 6)).toEqual([
    { label: "Favoris", value: "5" },
    { label: "Artistes favoris", value: "2" },
    { label: "Albums favoris", value: "0" },
    { label: "Pistes favorites", value: "1" },
    { label: "Radios favorites", value: "4" },
    { label: "Collections favorites", value: "2" },
  ]);
  expect(
    homeSummaryWithAccountFavourites(base, { annotatedCount: 3, radioCount: 0, collectionCount: 0 })
      .value,
  ).toContainEqual({
    label: "Collections favorites",
    value: "0",
  });
  expect(
    homeSummaryWithAccountFavourites(base, {
      annotatedCount: 3,
      radioCount: 0,
      collectionsPending: true,
    }).value,
  ).toContainEqual({
    label: "Collections favorites",
    value: "—",
  });
  expect(summary.value?.[1]).toBe(base.value?.[1]);
  expect(
    homeSummaryWithAccountFavourites(base, { annotatedCount: 3, radioCount: 0 }).value,
  ).toContainEqual({
    label: "Radios favorites",
    value: "0",
  });
  expect(
    homeSummaryWithAccountFavourites(base, { annotatedCount: 3, radioPending: true }).value,
  ).toContainEqual({
    label: "Radios favorites",
    value: "—",
  });
  expect(homeSummaryWithAccountFavourites(base, { annotatedCount: 3 }).value).toContainEqual({
    label: "Radios favorites",
    value: "Indisponible",
  });
  expect(summary.value).toContainEqual({ label: "Note moyenne :", value: "3,5 / 5" });
  expect(summary.value?.some((row) => row.label === "Notes personnelles")).toBe(true);
});

it("places the direct rating mean immediately after the explicitly labelled direct count", () => {
  const raw = homeStatisticsFixture();
  const data = homeDataFromStatistics(
    parseHomeStatistics(
      { ...raw, personal_summary: { ...raw.personal_summary, average_rating: 3.5 } },
      "server",
    ),
  );
  const rows = data.personalSummary.value!;
  const at = rows.findIndex((row) => row.label === "Évaluations directes");
  expect(at).toBeGreaterThanOrEqual(0);
  expect(rows[at]?.value).toBe(String(raw.personal_summary.rated_items));
  expect(rows[at + 1]).toEqual({ label: "Note moyenne :", value: "3,5 / 5" });
});

it("includes favourite collections in All's total without including favourite radios", () => {
  const raw = homeStatisticsFixture();
  const base = homeDataFromStatistics(
    parseHomeStatistics(
      {
        ...raw,
        personal_summary: { ...raw.personal_summary, favourites: 8 },
      },
      "server",
    ),
  ).personalSummary;
  expect(
    homeSummaryWithAccountFavourites(base, { annotatedCount: 8, radioCount: 3, collectionCount: 1 })
      .value,
  ).toContainEqual({
    label: "Favoris",
    value: "9",
  });
});

it("does not show a partial favourite total while the collection count is unknown", () => {
  const raw = homeStatisticsFixture();
  const base = homeDataFromStatistics(
    parseHomeStatistics(
      {
        ...raw,
        personal_summary: { ...raw.personal_summary, favourites: 8 },
      },
      "server",
    ),
  ).personalSummary;
  for (const pending of [true, false]) {
    expect(
      homeSummaryWithAccountFavourites(base, {
        annotatedCount: 8,
        collectionsPending: pending,
      }).value,
    ).toContainEqual({ label: "Favoris", value: pending ? "—" : "Indisponible" });
  }
  expect(
    homeSummaryWithAccountFavourites(base, {
      annotatedCount: 0,
      collectionCount: 0,
      radioCount: 5,
    }).value,
  ).toContainEqual({ label: "Favoris", value: "0" });
});

it("formats the numeric total after adding collections and keeps legacy totals unavailable", () => {
  changeLanguage("en");
  const raw = homeStatisticsFixture();
  const stats = parseHomeStatistics(
    {
      ...raw,
      personal_summary: { ...raw.personal_summary, favourites: 1234 },
    },
    "server",
  );
  const base = homeDataFromStatistics(stats).personalSummary;
  expect(
    homeSummaryWithAccountFavourites(base, {
      annotatedCount: 1234,
      collectionCount: 1,
    }).value?.[0]?.value,
  ).toBe(new Intl.NumberFormat("en").format(1235));
  const legacy = homeDataFromStatistics(parseHomeStatistics(raw, "server")).personalSummary;
  expect(
    homeSummaryWithAccountFavourites(legacy, {
      annotatedCount: undefined,
      collectionCount: 1,
    }).value,
  ).toHaveLength(legacy.value!.length + 2);
});

it("distinguishes brief measured listening from zero without inflating its amount", () => {
  const raw = homeStatisticsFixture("local");
  raw.daily = raw.daily.map((day, index) => ({ ...day, native_ms: index === 6 ? 15000 : 0 }));
  const days = homeDataFromStatistics(parseHomeStatistics(raw, "local")).weeklyListening.value!;
  expect(days[0]).toMatchObject({ amount: 0, valueLabel: "0 h 0 min" });
  expect(days[6]).toMatchObject({ amount: 15000, valueLabel: "< 1 min" });
});

import { createEffect, createRoot, getOwner, runWithOwner, untrack } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import type { HomeDashboardView } from "../components/HomeDashboardView";
import { defaultHomeSettings, type HomeSettings } from "../home/settings";
import { diagnosticOwner } from "../library/diagnostic-read-test-fixtures";
import { HomePage } from "./HomePage";

const fixture = vi.hoisted(() => ({
  settings: undefined as HomeSettings | undefined,
  library: vi.fn(),
  dashboard: vi.fn<(props: Parameters<typeof HomeDashboardView>[0]) => undefined>(),
  mediaCurrent: undefined as (() => boolean) | undefined,
  request: vi.fn(),
  identity: {},
  blank: () => ({
    current: () => undefined,
    pending: () => false,
    error: () => "",
    retainedError: () => "",
    refetch: () => {},
  }),
}));
function element(): object {
  return {
    get firstChild() {
      return element();
    },
    setAttribute() {},
    removeAttribute() {},
  };
}
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => element,
  effect: createEffect,
  insert: (_parent: unknown, value: () => unknown) => {
    if (typeof value === "function") createEffect(() => void value());
  },
  use: (callback: (node: unknown) => void, node: unknown) => untrack(() => callback(node)),
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../platform/desktop", () => ({ isNative: () => true, requestAede: fixture.request }));
vi.mock("../components/HomeDashboardView", () => ({ HomeDashboardView: fixture.dashboard }));
vi.mock("../components/HomeWeatherDialog", () => ({ HomeWeatherDialog: () => undefined }));
vi.mock("../components/LibrarySelectionPicker", () => ({
  LibrarySelectionPicker: () => undefined,
}));
vi.mock("../components/CoverPlay", () => ({ CoverPlay: () => undefined }));
vi.mock("../components/home-dashboard/ConcertsWidget", () => ({ ConcertsWidget: () => undefined }));
vi.mock("../components/account-connection", () => ({
  createAccountConnection: () => ({ Dialog: () => undefined, busy: () => false }),
}));
vi.mock("../library/account-preferences", () => ({
  interfaceProfileIdentity: () => fixture.identity,
}));
vi.mock("../library/tool-preferences", () => ({
  createToolPreferences: () => ({ value: () => ({ artistEditionView: "grouped" }) }),
}));
vi.mock("../library/public-holidays", () => ({
  storedHolidayCountry: () => "FR",
  calendarHolidayCountry: () => "FR",
}));
vi.mock("../library/achievement-loading", () => ({ createAchievementLoading: fixture.blank }));
vi.mock("../home/profile", () => ({
  createHomeProfile: () => ({
    value: () => fixture.settings!,
    ready: () => true,
    busy: () => false,
    error: () => "",
    reload: () => {},
  }),
}));
vi.mock("../home/statistics-read", () => ({ createHomeStatisticsRead: fixture.blank }));
vi.mock("../home/weather-read", () => ({ createHomeWeatherRead: fixture.blank }));
vi.mock("../home/automatic-location", () => ({
  createHomeLocation: () => ({ pending: () => false, error: () => "" }),
}));
vi.mock("../home/calendar", () => ({
  createHomeCalendar: () => ({
    sources: () => [],
    busy: () => false,
    events: () => [],
    partial: () => false,
    error: () => "",
  }),
}));
vi.mock("../home/discovery", () => ({
  createHomeRandom: () => ({ busy: () => false, error: () => "" }),
}));
vi.mock("../home/media", () => ({
  createHomeMedia: (_library: unknown, current: () => boolean) => {
    fixture.mediaCurrent = current;
    return { pendingArtwork: () => 0 };
  },
}));
afterEach(() => {
  vi.unstubAllGlobals();
  fixture.dashboard.mockClear();
  fixture.request.mockClear();
});
function mount(recent: boolean, busy = false) {
  fixture.settings = {
    ...defaultHomeSettings(),
    layout: [
      { id: "profile", visible: true },
      { id: "recentAlbums", visible: recent },
    ],
  };
  const owner = diagnosticOwner("https://fixture.invalid");
  fixture.library.mockReturnValue({
    session: () => owner,
    busy: () => busy,
    source: () => "server",
    publicSnapshot: () => undefined,
    waitForHomeArtwork: () => () => {},
    savedSettings: { accountName: () => "Fixture", error: () => "", status: () => "" },
    parental: { viewScope: () => "" },
    listenLater: {
      supported: () => false,
      error: () => "",
      waiting: () => false,
      loading: () => false,
      items: () => [],
      canClear: () => false,
    },
    radioListenLater: {
      available: () => true,
      stations: () => [{ uuid: "station", name: "Radio" }],
      error: () => "",
      loading: () => false,
      busy: () => false,
    },
    podcastSubscriptions: { ready: () => false, error: () => "Unavailable", feeds: () => [] },
  });
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("document", Object.assign(new EventTarget(), { hidden: false }));
  vi.stubGlobal("requestAnimationFrame", () => 0);
  vi.stubGlobal("cancelAnimationFrame", () => {});
  return createRoot((dispose) => {
    HomePage({ onNavigate: () => {} });
    return { dispose, owner: getOwner() };
  });
}

it("admits retained radio bookmarks with no statistics, catalogue or podcast snapshot", () => {
  const mounted = mount(false);
  try {
    runWithOwner(mounted.owner, () => expect(fixture.mediaCurrent?.()).toBe(true));
  } finally {
    mounted.dispose();
  }
});

it("reports recent albums as unavailable when no catalogue read can start", () => {
  const mounted = mount(true);
  try {
    runWithOwner(mounted.owner, () =>
      expect(fixture.dashboard.mock.lastCall?.[0].data.recentAlbums?.status).toBe("unavailable"),
    );
    expect(fixture.request).not.toHaveBeenCalled();
  } finally {
    mounted.dispose();
  }
});

it("keeps recent albums pending while catalogue synchronization is active", () => {
  const mounted = mount(true, true);
  try {
    runWithOwner(mounted.owner, () =>
      expect(fixture.dashboard.mock.lastCall?.[0].data.recentAlbums?.status).toBe("loading"),
    );
    expect(fixture.request).not.toHaveBeenCalled();
  } finally {
    mounted.dispose();
  }
});

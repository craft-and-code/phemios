import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { createPodcastReader } from "../podcasts/reader";
import type { PodcastsView } from "../components/PodcastsView";
import { feed } from "../podcasts/test-fixtures";
import { PodcastsPage } from "./PodcastsPage";
import { createPodcastDirectory } from "../podcasts/directory";
const held = vi.hoisted(() => ({
  library: {} as Record<string, unknown>,
  view: undefined as Parameters<typeof PodcastsView>[0] | undefined,
  reader: undefined as ReturnType<typeof createPodcastReader> | undefined,
  read: async (_url: string) => "xml",
}));
// This controller check never mounts DOM; browser stories exercise delegated events.
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
}));
vi.mock("../components/PodcastPreview", () => ({ PodcastPreview: () => undefined }));
vi.mock("../components/PodcastDiscovery", () => ({ PodcastDiscovery: () => undefined }));
vi.mock("../components/PodcastFeedDialog", () => ({ PodcastFeedDialog: () => undefined }));
vi.mock("../components/AccountNotice", () => ({ AccountNotice: () => undefined }));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/RefreshButton", () => ({ RefreshButton: () => undefined }));
vi.mock("../components/Icon", () => ({ Icon: () => undefined }));
vi.mock("../components/PodcastEpisodeList", () => ({ PodcastEpisodeList: () => undefined }));
vi.mock("../components/DownloadButton", () => ({ DownloadButton: () => undefined }));
vi.mock("../library/context", () => ({ useLibrary: () => held.library }));
vi.mock("../components/PodcastsView", () => ({
  PodcastsView: (props: Parameters<typeof PodcastsView>[0]) => {
    held.view = props;
  },
}));
vi.mock("../platform/desktop", () => ({
  hasWebServices: () => true,
  resolvePodcastFeed: async (url: string) => url,
  readPodcastFeed: (url: string) => held.read(url),
  downloadPodcastEpisode: vi.fn(),
}));
vi.mock("../podcasts/reader", async (original) => {
  const actual = await original<typeof import("../podcasts/reader")>();
  return {
    ...actual,
    createPodcastReader: (options: Parameters<typeof createPodcastReader>[0]) => {
      held.reader = actual.createPodcastReader({ ...options, decode: () => feed });
      return held.reader;
    },
  };
});
function mount(
  feeds: (typeof feed)[] = [],
  directory?: ReturnType<typeof createPodcastDirectory>,
  initialShow?: string,
) {
  const [policy, setPolicy] = createSignal(0),
    save = vi.fn(async () => true);
  const session = { account: { role: "user" } };
  held.library = {
    session: () => session,
    source: () => "server",
    parental: { viewScope: policy, podcastAllowed: () => policy() === 0 },
    podcastSubscriptions: {
      feeds: () => feeds,
      loading: () => false,
      writable: () => true,
      capture: () => ({ current: () => true, save }),
    },
  };
  const root = createRoot((dispose) => {
    held.library.podcastDirectory = directory ?? createPodcastDirectory(policy, vi.fn());
    PodcastsPage({ query: "", ...(initialShow ? { initialShow } : {}) });
    return { dispose };
  });
  return { ...root, setPolicy, save, reader: held.reader!, view: held.view! };
}
it("retires a podcast acquisition when the same account's parental policy changes", async () => {
  let finish!: (xml: string) => void;
  held.read = () =>
    new Promise((done) => {
      finish = done;
    });
  const state = mount();
  try {
    expect(state.view.discover).toBe(true);
    const loading = state.reader.load(feed.url, "preview");
    expect(state.reader.busy()).toBe("preview");
    state.setPolicy(1);
    expect(state.reader.busy()).toBe("");
    finish("xml");
    await loading;
    expect(state.view.selected).toBe("");
    expect(state.save).not.toHaveBeenCalled();
  } finally {
    state.dispose();
  }
});
it("clears an already visible podcast preview after the same account restricts its feed", async () => {
  held.read = async () => "xml";
  const state = mount();
  try {
    await state.reader.load(feed.url, "preview");
    expect(state.view.selected).toBe(feed.url);
    state.setPolicy(1);
    expect(state.view.selected).toBe("");
    expect(state.save).not.toHaveBeenCalled();
  } finally {
    state.dispose();
  }
});

it("keeps the selected subscription while refreshing another feed's metadata", async () => {
  held.read = async () => "xml";
  const first = { ...feed, url: "https://example.org/first.xml" };
  const state = mount([first, feed]);
  try {
    expect(state.view.discover).toBe(false);
    expect(state.view.selected).toBe(first.url);
    await state.reader.load(feed.url, "refresh");
    expect(state.save).toHaveBeenCalledOnce();
    expect(state.view.selected).toBe(first.url);
  } finally {
    state.dispose();
  }
});

it("restores the discovery tab and completed search after leaving and remounting the page", async () => {
  const read = vi.fn(async () => ({ country: "fr", term: "science", skipped: 0, items: [] }));
  const host = createRoot((dispose) => ({
    dispose,
    directory: createPodcastDirectory(() => "account", read),
  }));
  const first = mount([feed], host.directory);
  expect(first.view.discover).toBe(false);
  first.view.onDiscover(true);
  await host.directory.load("fr", "science");
  expect(first.view.discover).toBe(true);
  first.dispose();
  const returned = mount([feed], host.directory);
  try {
    expect(returned.view.discover).toBe(true);
    expect(host.directory.term()).toBe("science");
    expect(host.directory.data()?.term).toBe("science");
    expect(read).toHaveBeenCalledOnce();
  } finally {
    returned.dispose();
    host.dispose();
  }
});

it("refreshes a subscription each time it is opened, without fetching on ordinary page/tab navigation", async () => {
  const read = vi.fn(async () => "xml");
  held.read = read;
  const state = mount([feed]);
  try {
    expect(read).not.toHaveBeenCalled();
    state.view.onDiscover(true);
    state.view.onDiscover(false);
    expect(read).not.toHaveBeenCalled();
    state.view.onSelect(feed.url);
    await vi.waitFor(() => expect(state.save).toHaveBeenCalledOnce());
    expect(read).toHaveBeenCalledExactlyOnceWith(feed.url);
    expect(state.view.focused).toBe(true);
    state.view.onBack!();
    state.view.onSelect(feed.url);
    await vi.waitFor(() => expect(state.save).toHaveBeenCalledTimes(2));
    expect(read).toHaveBeenCalledTimes(2);
  } finally {
    state.dispose();
  }
});
it("refreshes a directly opened retained subscription without requiring Refresh", async () => {
  const read = vi.fn(async () => "xml");
  held.read = read;
  const state = mount([feed], undefined, feed.url);
  try {
    await vi.waitFor(() => expect(state.save).toHaveBeenCalledOnce());
    expect(read).toHaveBeenCalledExactlyOnceWith(feed.url);
    expect(state.view.focused).toBe(true);
    expect(state.view.selected).toBe(feed.url);
  } finally {
    state.dispose();
  }
});
it("keeps saved episodes visible and retires an automatic refresh on Back", async () => {
  let finish!: (xml: string) => void;
  held.read = () =>
    new Promise((resolve) => {
      finish = resolve;
    });
  const state = mount([feed]);
  try {
    state.view.onSelect(feed.url);
    expect(state.reader.busy()).toBe("refresh");
    expect(state.view.selected).toBe(feed.url);
    expect(state.view.focused).toBe(true);
    state.view.onBack!();
    finish("xml");
    await vi.waitFor(() => expect(state.reader.busy()).toBe(""));
    expect(state.save).not.toHaveBeenCalled();
    expect(state.view.focused).toBe(false);
  } finally {
    state.dispose();
  }
});

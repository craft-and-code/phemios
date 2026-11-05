import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { createPodcastReader } from "../podcasts/reader";
import type { PodcastsView } from "../components/PodcastsView";
import { feed } from "../podcasts/test-fixtures";
import { PodcastsPage } from "./PodcastsPage";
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
function mount() {
  const [policy, setPolicy] = createSignal(0),
    save = vi.fn(async () => true);
  const session = { account: { role: "user" } };
  held.library = {
    session: () => session,
    source: () => "server",
    parental: { viewScope: policy, podcastAllowed: () => policy() === 0 },
    podcastSubscriptions: {
      feeds: () => [],
      writable: () => true,
      capture: () => ({ current: () => true, save }),
    },
  };
  const root = createRoot((dispose) => {
    PodcastsPage({ query: "" });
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

import { createSignal, Show } from "solid-js";
import { expect } from "storybook/test";
import { PlaybackQueueView } from "../../../src/components/PlaybackQueueView";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { Icon } from "../../../src/components/Icon";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { EmptyState } from "../../../src/components/EmptyState";
const meta = {
  title: "Status/EmptyState",
  component: EmptyState,
  args: { icon: "heart", children: "Aucun album favori dans cette sélection." },
  render: (args) => (
    <div class="component-empty">
      <EmptyState {...args} />
    </div>
  ),
  parameters: {
    docs: {
      description: {
        component:
          "Actual presentation component with fictional values; no account or native action.",
      },
    },
  },
} satisfies Meta<typeof EmptyState>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Default: Story = {};
export const Tags: Story = {
  args: { icon: "tags", children: "Aucun élément tagué dans cette sélection." },
};
export const Layout: Story = {
  render: () => (
    <div>
      {[
        "Étiquettes",
        "Moods",
        "Favorites",
        "Rated",
        "Collections",
        "History",
        "Saved",
        "Artists",
        "Albums",
        "Tracks",
        "Countries",
        "Genres",
        "Composers",
        "Labels",
        "Podcasts",
        "Concerts",
        "Trophies",
        "Diagnostics",
        "Analyses",
        "Devices",
        "Playback",
        "Radio",
        "Search",
        "M3U",
      ].map((view) => (
        <main style={{ height: "400px" }} data-view={view}>
          <section class="page result-page">
            <StickyHeader separator={view !== "History"}>
              <div class="personal-selection-actions">
                <button class="icon-button" disabled aria-label="Collection">
                  <Icon name="library" />
                </button>
              </div>
            </StickyHeader>
            {view === "Saved" ? (
              <section class="wikipedia-panel">
                <p class="notice account-notice">
                  Connectez-vous pour accéder aux données de votre compte.
                </p>
                <EmptyState icon="heart">No retained results.</EmptyState>
              </section>
            ) : (
              <>
                <p class="notice account-notice">
                  Connectez-vous pour accéder aux données de votre compte.
                </p>
                {view === "Moods" && <div class="mood-cards" />}
                <EmptyState
                  icon={
                    (
                      {
                        Tags: "tags",
                        Moods: "moods",
                        Favorites: "heart",
                        Rated: "star",
                        Collections: "library",
                        History: "history",
                        Artists: "users",
                        Albums: "disc",
                        Tracks: "list",
                        Countries: "globe",
                        Genres: "genres",
                        Composers: "note",
                        Labels: "label",
                        Podcasts: "podcast",
                        Concerts: "concerts",
                        Trophies: "trophy",
                        Diagnostics: "doctor",
                        Analyses: "wave",
                        Devices: "drive",
                        Playback: "visualizer",
                        Radio: "radio",
                        Search: "search",
                        M3U: "playlist",
                      } as Record<string, string>
                    )[view] ?? "heart"
                  }
                >
                  No retained results.
                </EmptyState>
              </>
            )}
          </section>
        </main>
      ))}
    </div>
  ),
  play: ({ canvasElement }) => {
    const rows = [...canvasElement.querySelectorAll("main[data-view]")].map((page) => {
      const icon = page.querySelector(".empty-state > svg")!.getBoundingClientRect();
      const text = page.querySelector(".empty-state > p")!.getBoundingClientRect();
      expect(icon.width).toBe(38);
      expect(icon.height).toBe(38);
      const groupCenter = (icon.top + text.bottom) / 2 - page.getBoundingClientRect().top;
      return groupCenter;
    });
    for (const center of rows) expect(Math.abs(center - rows[0]!)).toBeLessThan(0.6);
  },
};

export const DisconnectedHistory: Story = {
  render: () => (
    <div>
      <main data-history-state="disconnected" style={{ height: "500px" }}>
        <section class="page result-page personal-page history-page">
          <StickyHeader separator={false}>
            <div class="personal-selection-actions history-selection-actions" />
          </StickyHeader>
          <div class="history-results">
            <p class="notice account-notice">
              Connectez-vous pour accéder aux données de votre compte.
            </p>
            <ul class="personal-list" />
          </div>
          <EmptyState icon="history">Aucun élément enregistré dans cette rubrique.</EmptyState>
        </section>
      </main>
      <main data-history-state="reference" style={{ height: "500px" }}>
        <section class="page result-page">
          <p class="notice account-notice">
            Connectez-vous pour accéder aux données de votre compte.
          </p>
          <EmptyState icon="history">Aucun élément enregistré dans cette rubrique.</EmptyState>
        </section>
      </main>
      <main data-history-state="connected-empty" style={{ height: "500px" }}>
        <section class="page result-page personal-page history-page">
          <StickyHeader separator={false}>
            <div class="personal-selection-actions history-selection-actions" />
          </StickyHeader>
          <div class="history-results">
            <ul class="personal-list" />
          </div>
          <EmptyState icon="history">Aucun élément enregistré dans cette rubrique.</EmptyState>
        </section>
      </main>
    </div>
  ),
  play: ({ canvasElement }) => {
    const disconnected = canvasElement.querySelector<HTMLElement>(
      '[data-history-state="disconnected"]',
    )!;
    const reference = canvasElement.querySelector<HTMLElement>('[data-history-state="reference"]')!;
    const connected = canvasElement.querySelector<HTMLElement>(
      '[data-history-state="connected-empty"]',
    )!;
    expect(disconnected.querySelector("header")!.getBoundingClientRect().height).toBe(0);
    const center = (page: HTMLElement) => {
      const icon = page.querySelector(".empty-state > svg")!.getBoundingClientRect();
      const text = page.querySelector(".empty-state > p")!.getBoundingClientRect();
      return (icon.top + text.bottom) / 2 - page.getBoundingClientRect().top;
    };
    expect(Math.abs(center(disconnected) - center(reference))).toBeLessThan(0.6);
    expect(
      connected.querySelector("header")!.getBoundingClientRect().height,
    ).toBeGreaterThanOrEqual(61);
    expect(connected.querySelector(".history-results")!.getBoundingClientRect().height).toBe(0);
  },
};

/** Compare the real page wrappers, including the standalone queue's independent layout. */
export const DisconnectedQueueNotice: Story = {
  render: () => (
    <div>
      <main data-notice-view="queue" style={{ height: "400px" }}>
        <section class="playback-page playlist-page">
          <PlaybackQueueView
            standalone
            headerVisible={false}
            count={0}
            actions={null}
            notices={
              <p class="notice account-notice">
                Connectez-vous pour accéder aux données de votre compte.
              </p>
            }
          >
            <ol />
          </PlaybackQueueView>
        </section>
      </main>
      <main data-notice-view="reference" style={{ height: "400px" }}>
        <section class="page result-page">
          <p class="notice account-notice">
            Connectez-vous pour accéder aux données de votre compte.
          </p>
          <EmptyState icon="heart">No retained results.</EmptyState>
        </section>
      </main>
    </div>
  ),
  play: ({ canvasElement }) => {
    const position = (name: string) => {
      const page = canvasElement.querySelector(`[data-notice-view="${name}"]`)!;
      const outer = page.getBoundingClientRect(),
        notice = page.querySelector(".account-notice")!.getBoundingClientRect();
      return {
        top: notice.top - outer.top,
        left: notice.left - outer.left,
        right: outer.right - notice.right,
        height: notice.height,
      };
    };
    expect(position("queue")).toEqual(position("reference"));
    const emptyGeometry = (name: string) => {
      const page = canvasElement.querySelector(`[data-notice-view="${name}"]`)!;
      const outer = page.getBoundingClientRect();
      const icon = page.querySelector(".empty-state > svg")!.getBoundingClientRect();
      const text = page.querySelector(".empty-state > p")!.getBoundingClientRect();
      return {
        x: icon.left + icon.width / 2 - outer.left,
        y: icon.top + icon.height / 2 - outer.top,
        size: icon.width,
        textTop: text.top - outer.top,
      };
    };
    const queue = emptyGeometry("queue"),
      reference = emptyGeometry("reference");
    for (const key of ["x", "y", "size", "textTop"] as const)
      expect(Math.abs(queue[key] - reference[key])).toBeLessThan(1);
  },
};

/** The real stopped-player wrappers must fill the scene, including with the queue open. */
export const StoppedPlaybackCentered: Story = {
  render: () => {
    const [queue, setQueue] = createSignal(false);
    return (
      <>
        <main style={{ height: "520px" }}>
          <section class="playback-page" classList={{ "queue-open": queue() }}>
            <div class="playback-main">
              <div class="playback-idle">
                <EmptyState icon="visualizer">Aucun morceau en lecture</EmptyState>
              </div>
            </div>
            <Show when={queue()}>
              <aside class="playback-queue">Liste de lecture</aside>
            </Show>
          </section>
        </main>
        <button onClick={() => setQueue(!queue())}>Toggle stopped queue</button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const centered = () => {
      const area = canvasElement.querySelector(".playback-main")!.getBoundingClientRect();
      const icon = canvasElement.querySelector(".empty-state > svg")!.getBoundingClientRect();
      const caption = canvasElement.querySelector(".empty-state > p")!.getBoundingClientRect();
      expect(Math.abs((icon.left + icon.right - area.left - area.right) / 2)).toBeLessThan(1);
      expect(Math.abs((icon.top + caption.bottom - area.top - area.bottom) / 2)).toBeLessThan(1);
    };
    centered();
    const button = canvasElement.querySelector<HTMLButtonElement>("button")!;
    button.click();
    centered();
    button.click();
    centered();
    canvasElement.dataset.uiChecked = "passed";
  },
};

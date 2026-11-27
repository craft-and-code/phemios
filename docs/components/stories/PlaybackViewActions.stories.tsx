import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { PlaybackViewActions } from "../../../src/components/PlaybackViewActions";
import { AudioScene } from "../../../src/components/AudioScene";
import { t } from "../../../src/i18n";
const meta = {
  title: "Media/PlaybackViewActions",
  component: PlaybackViewActions,
  args: { expanded: false, queue: false, onExpand: () => {}, onQueue: () => {} },
  render: (args) => {
    const [expanded, setExpanded] = createSignal(false),
      [queue, setQueue] = createSignal(false);
    return (
      <section
        class="playback-page"
        classList={{ "is-immersive": expanded() }}
        style={{ "min-height": "400px" }}
      >
        <div class="playback-main">
          <PlaybackViewActions
            {...args}
            expanded={expanded()}
            queue={queue()}
            onExpand={() => setExpanded(!expanded())}
            onQueue={() => setQueue(!queue())}
          />
          <Show when={queue()}>
            <button class="queue-close-fixture" onClick={() => setQueue(false)}>
              Fermer le volet
            </button>
          </Show>
          <div class="playback-stage">
            <header class="playback-view-header">
              <div>
                <h1>Les heures bleues</h1>
                <p>Émile Varenne</p>
              </div>
            </header>
            <div class="playback-visuals">
              <AudioScene scene="sphere" playing levels={[0.3, 0.6, 0.2, 0.4]} />
            </div>
          </div>
        </div>
      </section>
    );
  },
} satisfies Meta<typeof PlaybackViewActions>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Immersive: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(
      c.getByRole("button", { name: t("Afficher la vue Lecture en plein écran") }),
    );
    const rect = canvasElement.querySelector(".playback-page")!.getBoundingClientRect();
    expect(rect.top).toBe(0);
    expect(Math.abs(rect.height - window.innerHeight)).toBeLessThan(1);
    expect(Math.abs(rect.width - window.innerWidth)).toBeLessThan(1);
    const list = c.getByRole("button", { name: t("Afficher ou masquer la liste de lecture") });
    expect(list).not.toHaveAttribute("aria-busy");
    expect(list.querySelector(".activity-glyph")).toBeNull();
    await userEvent.click(list);
    expect(
      c.queryByRole("button", { name: t("Afficher ou masquer la liste de lecture") }),
    ).not.toBeInTheDocument();
    await userEvent.click(c.getByRole("button", { name: "Fermer le volet" }));
    const reopened = c.getByRole("button", { name: t("Afficher ou masquer la liste de lecture") });
    expect(reopened).not.toHaveAttribute("aria-busy");
    expect(reopened.querySelector(".spinner")).toBeNull();
    await userEvent.click(
      c.getByRole("button", { name: t("Quitter le plein écran de la vue Lecture") }),
    );
    expect(canvasElement.querySelector(".is-immersive")).toBeNull();
    canvasElement.dataset.playbackActionsChecked = "passed";
  },
};

export const NoReceiverShortcuts: Story = {
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("button", { name: "AirPlay" })).not.toBeInTheDocument();
    expect(canvas.queryByRole("button", { name: "Chromecast" })).not.toBeInTheDocument();
    expect(
      canvas.getByRole("button", { name: t("Afficher la vue Lecture en plein écran") }),
    ).toBeVisible();
    canvasElement.dataset.receiversChecked = "passed";
  },
};

export const QueueGap: Story = {
  render: () => (
    <main style={{ margin: "0", padding: "0" }}>
      <section class="playback-page queue-open" style={{ "min-height": "400px" }}>
        <div class="playback-main">
          <PlaybackViewActions queue expanded={false} onExpand={() => {}} onQueue={() => {}} />
        </div>
        <aside class="playback-queue">
          <h2>Liste de lecture</h2>
        </aside>
      </section>
    </main>
  ),
  play: ({ canvasElement }) => {
    const icon = within(canvasElement)
      .getByRole("button", { name: t("Afficher la vue Lecture en plein écran") })
      .getBoundingClientRect();
    const drawer = canvasElement.querySelector(".playback-queue")!.getBoundingClientRect();
    if (window.innerWidth > 1100) {
      expect(drawer.left - icon.right).toBeGreaterThanOrEqual(0);
      expect(drawer.left - icon.right).toBeLessThanOrEqual(24);
    } else {
      const page = canvasElement.querySelector(".playback-page")!.getBoundingClientRect();
      expect(drawer.right).toBeLessThanOrEqual(page.right);
      expect(drawer.left).toBeGreaterThanOrEqual(page.left);
    }
  },
};

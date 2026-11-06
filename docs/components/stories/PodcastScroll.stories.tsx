import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For } from "solid-js";
import { expect, within, userEvent } from "storybook/test";
import { PodcastsView } from "../../../src/components/PodcastsView";
import { PodcastPreview } from "../../../src/components/PodcastPreview";
import { t } from "../../../src/i18n";
function Scene() {
  const [focused, setFocused] = createSignal(false);
  return (
    <main style={{ height: "560px", width: "100%" }}>
      <PodcastsView
        discover={false}
        focused={focused()}
        onBack={() => setFocused(false)}
        feeds={[
          { url: "https://example.org/feed", title: "Les horizons", author: "Studio fictif" },
        ]}
        selected=""
        onSelect={() => setFocused(true)}
        onDiscover={() => {}}
        onOpenFeed={() => {}}
        detail={
          <PodcastPreview
            feed={{
              url: "https://example.org/feed",
              title: "Les horizons",
              author: "Studio fictif",
              episodes: [],
            }}
            subscribed
            canSubscribe
            busy={false}
            onSubscribe={() => {}}
            onUnsubscribe={() => {}}
          >
            <ol>
              <For each={Array.from({ length: 40 }, (_, n) => n + 1)}>
                {(n) => <li style={{ padding: "18px" }}>Épisode {n} · Une rencontre musicale</li>}
              </For>
            </ol>
          </PodcastPreview>
        }
      />
    </main>
  );
}
const meta = {
  title: "Media/PodcastScroll",
  component: Scene,
  render: () => <Scene />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LongSubscription: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: t("Consulter {0}", "Les horizons") }));
    const pane = canvasElement.querySelector<HTMLElement>(".podcast-detail-workspace")!;
    const main = canvasElement.querySelector("main")!.getBoundingClientRect();
    expect(pane.getBoundingClientRect().bottom).toBeLessThanOrEqual(main.bottom + 1);
    expect(pane.scrollHeight).toBeGreaterThan(pane.clientHeight + 100);
    pane.scrollTop = pane.scrollHeight;
    expect(pane.scrollTop).toBeGreaterThan(100);
    canvasElement.dataset.podcastScrollChecked = "passed";
  },
};

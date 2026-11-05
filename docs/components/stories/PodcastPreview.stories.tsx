import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { PodcastPreview } from "../../../src/components/PodcastPreview";
import { PodcastEpisodeList } from "../../../src/components/PodcastEpisodeList";
import { Icon } from "../../../src/components/Icon";
import { feed } from "../../../src/podcasts/test-fixtures";
import { t } from "../../../src/i18n";
const meta = {
  title: "Media/PodcastPreview",
  component: PodcastPreview,
  args: {
    feed,
    subscribed: false,
    canSubscribe: true,
    busy: false,
    onBack: () => {},
    onSubscribe: () => {},
    children: undefined,
  },
  render: (args) => {
    const [subscribed, setSubscribed] = createSignal(false),
      [playing, setPlaying] = createSignal("");
    return (
      <div class="podcasts-page">
        <PodcastPreview {...args} subscribed={subscribed()} onSubscribe={() => setSubscribed(true)}>
          <PodcastEpisodeList
            episodes={feed.episodes}
            scope={feed.url}
            actions={(row) => (
              <button
                class="icon-button quiet"
                aria-label={t("Lire {0}", row.title)}
                onClick={() => setPlaying(row.id)}
              >
                <Icon name="play" />
              </button>
            )}
          />
        </PodcastPreview>
        <output aria-label="Preview playback">{playing()}</output>
      </div>
    );
  },
} satisfies Meta<typeof PodcastPreview>;
export default meta;
type Story = StoryObj<typeof meta>;
export const BeforeSubscribing: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(
      getComputedStyle(canvasElement.querySelector(".podcast-episode-results ul")!).listStyleType,
    ).toBe("none");
    expect(c.getByRole("button", { name: t("S’abonner") })).toBeEnabled();
    await userEvent.click(c.getByRole("button", { name: t("Lire {0}", feed.episodes[0]!.title) }));
    expect(c.getByLabelText("Preview playback")).toHaveTextContent(feed.episodes[0]!.id);
    expect(c.getByRole("button", { name: t("S’abonner") })).toBeEnabled();
    for (const node of canvasElement.querySelectorAll(
      ".podcast-preview-heading, .podcast-episode-results",
    ))
      expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth + 1);
    await userEvent.click(c.getByRole("button", { name: t("S’abonner") }));
    expect(c.getByText(t("Déjà abonné"))).toBeVisible();
    canvasElement.dataset.podcastPreviewChecked = "passed";
  },
};
export const Narrow: Story = {
  ...BeforeSubscribing,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};
export const ReadOnly: Story = {
  args: { canSubscribe: false },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("button", { name: t("S’abonner") })).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: t("Lire {0}", feed.episodes[0]!.title) }));
    expect(c.getByLabelText("Preview playback")).toHaveTextContent(feed.episodes[0]!.id);
    canvasElement.dataset.podcastPreviewChecked = "passed";
  },
};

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
    const [subscribed, setSubscribed] = createSignal(args.subscribed),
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
    for (const button of canvasElement.querySelectorAll("button.icon-button")) {
      const b = button.getBoundingClientRect(),
        svg = button.querySelector("svg")?.getBoundingClientRect();
      if (!svg) continue;
      expect(Math.abs(b.left + b.width / 2 - svg.left - svg.width / 2)).toBeLessThan(0.6);
      expect(Math.abs(b.top + b.height / 2 - svg.top - svg.height / 2)).toBeLessThan(0.6);
    }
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

export const Subscription: Story = {
  args: {
    subscribed: true,
    compact: true,
    feed: {
      ...feed,
      image:
        "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23395945'/%3E%3C/svg%3E",
    },
    actions: (
      <>
        <button class="icon-button quiet" aria-label={t("Actualiser les épisodes")}>
          <Icon name="refresh" />
        </button>
        <button class="icon-button quiet icon-close" aria-label={t("Se désabonner")}>
          <Icon name="close" />
        </button>
      </>
    ),
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(canvasElement.querySelector(".podcast-preview-heading")).toBeNull();
    expect(canvasElement.querySelector("img")).toBeNull();
    expect(c.queryByRole("heading", { name: feed.title })).toBeNull();
    expect(c.getByRole("heading", { name: t("Les épisodes") })).toBeVisible();
    const refresh = c.getByRole("button", { name: t("Actualiser les épisodes") });
    const remove = c.getByRole("button", { name: t("Se désabonner") });
    expect(refresh).toBeEnabled();
    expect(remove).toBeEnabled();
    const a = refresh.getBoundingClientRect(),
      b = remove.getBoundingClientRect();
    expect(Math.abs(a.top + a.height / 2 - b.top - b.height / 2)).toBeLessThan(1);
    for (const node of canvasElement.querySelectorAll(
      ".podcast-preview, .podcast-directory-heading",
    ))
      expect(node.scrollWidth).toBeLessThanOrEqual(node.clientWidth + 1);
    await userEvent.click(c.getByRole("button", { name: t("Lire {0}", feed.episodes[0]!.title) }));
    expect(c.getByLabelText("Preview playback")).toHaveTextContent(feed.episodes[0]!.id);
    canvasElement.dataset.podcastPreviewChecked = "passed";
  },
};
export const SubscriptionNarrow: Story = {
  ...Subscription,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

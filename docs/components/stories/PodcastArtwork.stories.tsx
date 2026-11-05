import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { parsePodcastFeed } from "../../../src/podcasts/feed";
const meta = {
  title: "Media/PodcastArtwork",
  render: () => <p>RSS, iTunes and Atom cover metadata parsing</p>,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Formats: Story = {
  play: async ({ canvasElement }) => {
    const item =
      '<item><title>Episode</title><enclosure url="https://example.org/audio.mp3" type="audio/mpeg"/></item>';
    const rss = (image: string) =>
      `<rss xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"><channel><title>Feed</title>${image}${item}</channel></rss>`;
    for (const image of [
      '<itunes:image href="https://example.org/cover.jpg"/>',
      "<image><url>cover.jpg</url></image>",
      '<image><url>http://example.org/legacy.jpg</url></image><itunes:image href="https://example.org/cover.jpg"/>',
      '<image/><itunes:image href="https://example.org/cover.jpg"/>',
    ]) {
      const feed = parsePodcastFeed(rss(image), "https://example.org/feed.xml");
      expect(feed.image).toBe("https://example.org/cover.jpg");
      expect(feed.episodes).toHaveLength(1);
    }
    expect(
      parsePodcastFeed(
        rss('<itunes:image href="file:///private/cover.jpg"/>'),
        "https://example.org/feed.xml",
      ).image,
    ).toBeUndefined();
    const atom =
      '<feed xmlns="http://www.w3.org/2005/Atom"><title>Feed</title><logo>https://example.org/cover.jpg</logo></feed>';
    expect(parsePodcastFeed(atom, "https://example.org/feed.xml").image).toBe(
      "https://example.org/cover.jpg",
    );
    canvasElement.dataset.artworkChecked = "passed";
  },
};

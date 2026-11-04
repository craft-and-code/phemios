import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { For } from "solid-js";
import { TrackMetadataLink } from "../../../src/components/TrackMetadataLink";
import { trackMetadataTarget, trackMetadataParts } from "../../../src/library/track-metadata-links";
const id = "11111111-1111-4111-8111-111111111111";
const detail = { reference: "track:fixture", release: null, credits: [] };
const examples = [
  ["musicbrainz_albumartistid", "artist", id],
  ["musicbrainz_albumid", "release", "22222222-2222-3222-8222-222222222222"],
  ["musicbrainz_artistid", "artist", id],
  ["musicbrainz_recordingid", "recording", "33333333-3333-4333-8333-333333333333"],
  ["musicbrainz_releasegroupid", "release-group", "44444444-4444-3444-8444-444444444444"],
  ["musicbrainz_trackid", "track", "55555555-5555-4555-8555-555555555555"],
] as const;
const meta = {
  title: "Catalog/TrackMetadataLink",
  component: TrackMetadataLink,
  args: {
    value: id,
    target: { kind: "route", href: `https://musicbrainz.org/artist/${id}`, external: true },
  },
} satisfies Meta<typeof TrackMetadataLink>;
export default meta;
type Story = StoryObj<typeof meta>;
export const MusicBrainzIds: Story = {
  render: () => (
    <dl class="file-tags">
      <For each={examples}>
        {([field, , value]) => {
          const target = trackMetadataTarget(field, value, detail, [], []);
          return (
            <div>
              <dt>{field}</dt>
              <dd>
                {target?.kind === "route" ? (
                  <TrackMetadataLink target={target} value={value} />
                ) : (
                  value
                )}
              </dd>
            </div>
          );
        }}
      </For>
    </dl>
  ),
  play: ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole("link");
    expect(links).toHaveLength(6);
    examples.forEach(([, page, value], index) => {
      expect(links[index]!).toHaveAttribute("href", `https://musicbrainz.org/${page}/${value}`);
      expect(links[index]!).toHaveAttribute("target", "_blank");
      expect(links[index]!).toHaveAttribute("rel", "noopener noreferrer");
      expect(links[index]!).toHaveTextContent(value);
    });
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.metadataLinksChecked = "passed";
  },
};
export const InternalIdentity: Story = {
  args: { value: "Fictional artist", target: { kind: "route", href: "#/artist/artist%3Afixture" } },
  play: ({ canvasElement }) => {
    const link = within(canvasElement).getByRole("link");
    expect(link).not.toHaveAttribute("target");
    expect(link).not.toHaveAttribute("rel");
  },
};
export const Narrow: Story = {
  ...MusicBrainzIds,
  decorators: [
    (Story) => (
      <div style={{ width: "300px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const IndividualPerformers: Story = {
  render: () => {
    const value = "Avery Vale; Morgan Reed; Avery Vale feat. Morgan Reed";
    const credits = [
      { reference: "artist:avery", name: "Avery Vale", role: "performer", source: "file" },
      { reference: "artist:morgan", name: "Morgan Reed", role: "performer", source: "file" },
    ];
    const track = { ...detail, credits };
    return (
      <dl class="file-tags" style={{ width: "360px", "max-width": "100%" }}>
        <div>
          <dt>performer</dt>
          <dd>
            <For each={trackMetadataParts("performer", value, track)}>
              {(part) => {
                const target =
                  !part.literal && trackMetadataTarget("performer", part.value, track, [], []);
                return target && target.kind === "route" ? (
                  <TrackMetadataLink target={target} value={part.value} />
                ) : (
                  part.value
                );
              }}
            </For>
          </dd>
        </div>
      </dl>
    );
  },
  play: ({ canvasElement }) => {
    const links = within(canvasElement).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([
      "Avery Vale",
      "Morgan Reed",
      "Avery Vale",
      "Morgan Reed",
    ]);
    expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "#/artist/artist%3Aavery",
      "#/artist/artist%3Amorgan",
      "#/artist/artist%3Aavery",
      "#/artist/artist%3Amorgan",
    ]);
    expect(canvasElement.querySelector("dd")?.textContent).toBe(
      "Avery Vale; Morgan Reed; Avery Vale feat. Morgan Reed",
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.performerLinksChecked = "passed";
  },
};

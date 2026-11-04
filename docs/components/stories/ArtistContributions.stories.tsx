import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { For, type JSX } from "solid-js";
import { ArtistContributions } from "../../../src/components/ArtistContributions";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import type { Album, Artist } from "../../../src/library/types";
const artists: Artist[] = [
  {
    reference: "artist:north",
    name: "The Northern Lights",
    genre: "",
    country: null,
    biography: "",
    artwork: false,
  },
  {
    reference: "artist:coast",
    name: "Coastline Ensemble",
    genre: "",
    country: null,
    biography: "",
    artwork: false,
  },
];
const editions: Album[] = [
  {
    reference: "release:one",
    artist: artists[0]!.reference,
    title: "Evening Sessions",
    year: 2023,
    compilation: false,
    tags: [],
  },
  {
    reference: "release:two",
    artist: artists[0]!.reference,
    title: "Northern Echoes",
    year: 2024,
    compilation: false,
    tags: [],
  },
  {
    reference: "release:three",
    artist: artists[1]!.reference,
    title: "Across the Water",
    year: 2025,
    compilation: false,
    tags: [],
  },
];
const compilation = {
  ...editions[0]!,
  reference: "release:anthology",
  artist: null,
  title: "Shared Horizons",
  compilation: true,
};
const renderAlbums = (albums: readonly Album[], heading?: (album: Album) => JSX.Element) => (
  <div class="album-grid" style={{ "--album-cover-min": "140px" }}>
    <For each={albums}>
      {(album) => (
        <AlbumCardView
          href={`#/album/${album.reference}`}
          title={album.title}
          heading={heading?.(album)}
          year={album.year ?? "—"}
          artwork={
            <div class="artwork" data-palette="1">
              <span>{album.title}</span>
            </div>
          }
          actions={<></>}
        />
      )}
    </For>
  </div>
);
const meta = {
  title: "Catalog/ArtistContributions",
  component: ArtistContributions,
  args: { artists, participations: editions, compilations: [compilation], children: renderAlbums },
  render: (args) => (
    <div class="artist-content">
      <ArtistContributions {...args} />
    </div>
  ),
} satisfies Meta<typeof ArtistContributions>;
export default meta;
type Story = StoryObj<typeof meta>;
function checkSections(canvasElement: HTMLElement, narrow = false) {
  const canvas = within(canvasElement);
  const participations = canvas.getByRole("heading", { name: "Participations" });
  const compilations = canvas.getByRole("heading", { name: "Compilation" });
  expect(participations.getBoundingClientRect().top).toBeLessThan(
    compilations.getBoundingClientRect().top,
  );
  expect(canvas.getAllByRole("link", { name: "Avec The Northern Lights" })[0]!).toHaveAttribute(
    "href",
    "#/artist/artist%3Anorth",
  );
  expect(canvas.getAllByRole("link", { name: "Avec The Northern Lights" })).toHaveLength(2);
  const cards = [
    ...canvasElement.querySelectorAll<HTMLElement>(".artist-participations .album-card"),
  ];
  expect(cards).toHaveLength(3);
  for (const card of cards) {
    expect(card.querySelector(".album-card-heading")!.getBoundingClientRect().bottom).toBeLessThan(
      card.querySelector(".album-cover")!.getBoundingClientRect().top,
    );
  }
  const covers = cards.map((card) => card.querySelector(".album-cover")!.getBoundingClientRect());
  if (narrow) expect(covers[2]!.top).toBeGreaterThan(covers[0]!.top);
  else expect(Math.abs(covers[2]!.top - covers[0]!.top)).toBeLessThan(1);
  expect(canvasElement.querySelector(".artist-compilations")).toHaveTextContent("Shared Horizons");
  expect(canvasElement.querySelector(".artist-participations")).not.toHaveTextContent(
    "Shared Horizons",
  );
  const surface = canvasElement.querySelector<HTMLElement>(".artist-contributions")!;
  expect(surface.scrollWidth).toBeLessThanOrEqual(surface.clientWidth + 1);
  canvasElement.dataset.contributionChecked = "passed";
}
export const Sections: Story = {
  play: ({ canvasElement }) => checkSections(canvasElement),
};
export const Singular: Story = {
  args: {
    participations: editions.slice(0, 1),
    compilations: [compilation, { ...compilation, reference: "release:second-anthology" }],
  },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("heading", { name: "Participation" })).toBeVisible();
    expect(canvas.getByRole("heading", { name: "Compilations" })).toBeVisible();
    expect(canvas.queryByRole("heading", { name: "Participations" })).toBeNull();
    canvasElement.dataset.contributionChecked = "passed";
  },
};
export const UnknownCredit: Story = {
  args: { participations: [{ ...editions[0]!, artist: null }], compilations: [] },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText("Artiste principal non renseigné")).toBeVisible();
    expect(canvas.queryByRole("link", { name: /^Avec / })).toBeNull();
    expect(canvas.queryByRole("heading", { name: "Compilation" })).toBeNull();
    canvasElement.dataset.contributionChecked = "passed";
  },
};
export const Narrow: Story = {
  play: ({ canvasElement }) => checkSections(canvasElement, true),
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const English: Story = {
  args: { participations: editions.slice(0, 1), compilations: [compilation] },
  globals: { language: "en" },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("heading", { name: "Contribution" })).toBeVisible();
    expect(canvas.getByRole("heading", { name: "Compilation" })).toBeVisible();
    expect(canvas.getByRole("link", { name: "With The Northern Lights" })).toBeVisible();
    canvasElement.dataset.contributionChecked = "passed";
  },
};

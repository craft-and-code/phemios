import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within, userEvent } from "storybook/test";
import { createSignal, For, Show, type JSX } from "solid-js";
import { ReleaseTypeFilter } from "../../../src/components/ReleaseTypeFilter";
import { ArtistContributions } from "../../../src/components/ArtistContributions";
import { ContributionTracksView } from "../../../src/components/ContributionTracksView";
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
const renderAlbums = (
  albums: readonly Album[],
  heading?: (album: Album) => JSX.Element,
  details?: (album: Album) => JSX.Element,
) => (
  <div class="album-grid" style={{ "--album-cover-min": "140px" }}>
    <For each={albums}>
      {(album) => (
        <AlbumCardView
          href={`#/album/${album.reference}`}
          title={album.title}
          heading={heading?.(album)}
          details={details?.(album)}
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

export const CreditedTracks: Story = {
  args: {
    tracks: (album) => (
      <ContributionTracksView
        tracks={
          album.reference === "release:one"
            ? [
                {
                  reference: "track:guest-one",
                  title: "A very long guest performance title which stays inside its album card",
                },
                { reference: "track:guest-two", title: "Evening theme" },
              ]
            : []
        }
        onOpen={() => {}}
      />
    ),
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const cards = [
      ...canvasElement.querySelectorAll<HTMLElement>(".artist-participations .album-card"),
    ];
    const before = cards.map(
      (card) => card.querySelector(".album-cover")!.getBoundingClientRect().top,
    );
    await userEvent.click(within(cards[0]!).getByText("Pistes concernées"));
    const track = within(cards[0]!).getByRole("link", { name: "Evening theme" });
    expect(track).toBeVisible();
    expect(track).toHaveAttribute("href", "#/track/track%3Aguest-two");
    expect(track.closest(".album-title-link")).toBeNull();
    for (let i = 0; i < cards.length; i++) {
      const top = cards[i]!.querySelector(".album-cover")!.getBoundingClientRect().top;
      if (before[i] === before[0]) expect(top).toBe(before[i]);
      else expect(top).toBeGreaterThanOrEqual(before[i]!);
      expect(cards[i]!.scrollWidth).toBeLessThanOrEqual(cards[i]!.clientWidth + 1);
    }
    await userEvent.click(within(cards[1]!).getByText("Pistes concernées"));
    expect(within(cards[1]!).getByText("Aucun crédit par piste renseigné.")).toBeVisible();
    canvasElement.dataset.creditedTracksChecked = "passed";
  },
};
export const NarrowCreditedTracks: Story = {
  ...CreditedTracks,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const LiveRecordings: Story = {
  args: {
    concerts: [
      {
        ...editions[0]!,
        reference: "release:live",
        title: "Night on stage",
        releaseCategory: "live",
      },
    ],
  },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    const live = c.getByRole("heading", { name: "Concert" });
    expect(live.getBoundingClientRect().top).toBeLessThan(
      c.getByRole("heading", { name: "Participations" }).getBoundingClientRect().top,
    );
    expect(canvasElement.querySelector(".artist-concerts")).toHaveTextContent("Night on stage");
    expect(canvasElement.querySelector(".artist-participations")).not.toHaveTextContent(
      "Night on stage",
    );
    canvasElement.dataset.liveSectionChecked = "passed";
  },
};

export const EmptyWithControls: Story = {
  args: {
    participations: [],
    compilations: [],
    filters: (
      <Show when={false}>
        <span>Filtre indisponible</span>
      </Show>
    ),
    participationPagination: (
      <Show when={false}>
        <span>Pagination indisponible</span>
      </Show>
    ),
  },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("heading")).toBeNull();
    expect(canvasElement.querySelector(".artist-contributions section")).toBeNull();
    expect(canvasElement.querySelector(".album-grid")).toBeNull();
    expect(
      canvasElement.querySelector(".artist-contributions")!.getBoundingClientRect().height,
    ).toBe(0);
    canvasElement.dataset.emptyContributionsChecked = "passed";
  },
};

export const FilteredEmpty: Story = {
  render: (args) => {
    const [live, setLive] = createSignal(true);
    return (
      <ArtistContributions
        {...args}
        participations={live() ? [] : editions}
        compilations={[]}
        filters={
          <ReleaseTypeFilter
            totals={{ album: 3, live: 0 }}
            value={live() ? "live" : "album"}
            onChange={(category) => setLive(category === "live")}
          />
        }
        participationPagination={
          <Show when={false}>
            <span>Pagination indisponible</span>
          </Show>
        }
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("heading")).toBeNull();
    expect(canvasElement.querySelector(".album-grid")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Albums (3)" }));
    expect(canvas.getByRole("heading", { name: "Participations" })).toBeVisible();
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(3);
    canvasElement.dataset.filteredContributionsChecked = "passed";
  },
};

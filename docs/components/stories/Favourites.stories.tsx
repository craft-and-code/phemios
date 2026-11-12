import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { PersonalFilters } from "../../../src/components/PersonalFilters";
import { PersonalResults } from "../../../src/components/PersonalResults";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { Icon } from "../../../src/components/Icon";
import type { PersonalItem } from "../../../src/library/personal-items";
const items: PersonalItem[] = [
  { reference: "artist:one", kind: "artist", title: "Artiste favori", metadata: "Jazz", rating: 2 },
  { reference: "release:one", kind: "album", title: "Album favori", metadata: "2000", rating: 4 },
  {
    reference: "track:one",
    kind: "track",
    title: "Titre favori",
    metadata: "Album favori",
    rating: 5,
  },
];
const meta = {
  title: "Library/Favourites",
  component: PersonalFilters,
  args: { mode: "favourites", kind: "all", onKind: () => {} },
  render: (args) => {
    const [kind, setKind] = createSignal(args.kind),
      [played, setPlayed] = createSignal("");
    const visible = () =>
      items.filter(
        (item) =>
          kind() === "all" ||
          { all: "", artists: "artist", albums: "album", tracks: "track" }[kind()] === item.kind,
      );
    return (
      <>
        <PersonalFilters
          {...args}
          mode="favourites"
          kind={kind()}
          onKind={setKind}
          count={visible().length}
        />
        <PersonalResults
          mode="favourites"
          kind={kind()}
          artists={visible().filter((item) => item.kind === "artist")}
          albums={visible().filter((item) => item.kind === "album")}
          tracks={visible().filter((item) => item.kind === "track")}
          tracksPending={false}
          tracksError=""
          onRetry={() => {}}
          artwork={(item) => (
            <div class="artwork" role="img" aria-label={item.title}>
              <span class="cover-fallback">
                <Icon name={item.kind === "artist" ? "users" : "disc"} />
              </span>
            </div>
          )}
          actions={(item) => (
            <CoverPlayView
              reference={item.reference}
              title={item.title}
              onPlay={async () => {
                setPlayed(item.reference);
              }}
            />
          )}
        />
        <output aria-label="Lecture demandée">{played()}</output>
      </>
    );
  },
} satisfies Meta<typeof PersonalFilters>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AllKinds: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Artistes",
      "Albums",
      "Titres",
    ]);
    expect(canvasElement.querySelector(".result-count")!).toHaveTextContent("3 résultat(s)");
    expect(canvasElement.querySelector(".rating-summary")).toBeNull();
    expect(c.queryByText("Note minimale")).not.toBeInTheDocument();
    const choose = async (name: string) => {
      await userEvent.click(c.getByRole("combobox", { name: "Type de favori" }));
      await userEvent.click(within(document.body).getByRole("option", { name }));
    };
    for (const [name, kind, reference] of [
      ["Artistes", "Artiste", "artist%3Aone"],
      ["Albums", "Album", "release%3Aone"],
      ["Titres", "Titre", "track%3Aone"],
    ]) {
      await choose(name!);
      await waitFor(() => expect(c.getByText(kind!, { exact: true })).toBeInTheDocument());
      expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(1);
      expect(canvasElement.querySelector(".album-title-link")?.getAttribute("href")).toContain(
        reference!,
      );
      expect(canvasElement.querySelector(".result-count")!).toHaveTextContent("1 résultat(s)");
    }
    await userEvent.click(c.getByRole("button", { name: "Lire Titre favori" }));
    expect(c.getByLabelText("Lecture demandée")).toHaveTextContent("track:one");
    await choose("Tout");
    expect(c.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Artistes",
      "Albums",
      "Titres",
    ]);
    canvasElement.dataset.favouritesChecked = "passed";
  },
};
export const EndSpacing: Story = {
  decorators: [
    (Story) => (
      <main style={{ height: "340px", width: "240px", "max-width": "100%" }}>
        <section class="page result-page personal-selection-page favourites-page">
          <Story />
        </section>
      </main>
    ),
  ],
  play: ({ canvasElement }) => {
    const scroller = canvasElement.querySelector<HTMLElement>("main")!;
    const last = scroller.querySelector<HTMLElement>(".rated-section:last-of-type")!;
    scroller.scrollTop = scroller.scrollHeight;
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(
      scroller.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom,
    ).toBeCloseTo(24, 0);
    canvasElement.dataset.endSpacingChecked = "passed";
  },
};

export const FailedTracksKeepOtherKinds: Story = {
  render: () => (
    <PersonalResults
      mode="favourites"
      kind="all"
      artists={items.slice(0, 1)}
      albums={items.slice(1, 2)}
      tracks={[]}
      tracksPending={false}
      tracksError="Source indisponible"
      onRetry={() => {}}
      artwork={() => undefined}
      actions={() => undefined}
    />
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Artiste favori")).toBeInTheDocument();
    expect(c.getByText("Album favori")).toBeInTheDocument();
    expect(c.getByRole("button", { name: "Réessayer" })).toBeEnabled();
    expect(canvasElement.querySelector(".rating-summary")).toBeNull();
    canvasElement.dataset.favouritesChecked = "passed";
  },
};
export const EmptyTracks: Story = {
  render: () => (
    <PersonalResults
      mode="favourites"
      kind="tracks"
      artists={[]}
      albums={[]}
      tracks={[]}
      tracksPending={false}
      tracksError=""
      onRetry={() => {}}
      artwork={() => undefined}
      actions={() => undefined}
    />
  ),
  play: async ({ canvasElement }) => {
    expect(
      within(canvasElement).getByText("Aucun titre favori dans cette sélection."),
    ).toBeInTheDocument();
    expect(
      within(canvasElement).queryByText("Aucun titre noté dans cette sélection."),
    ).not.toBeInTheDocument();
    canvasElement.dataset.favouritesChecked = "passed";
  },
};

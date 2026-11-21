import { RatedResults } from "../../../src/components/RatedResults";
import { batch, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { RatedFilters } from "../../../src/components/RatedFilters";
import { RatedItemGrid, type RatedItem } from "../../../src/components/RatedItemGrid";
import { Icon } from "../../../src/components/Icon";
const items: RatedItem[] = [
  { reference: "release:one", kind: "album", title: "Album annoté", metadata: "2001", rating: 3 },
  {
    reference: "release:two",
    kind: "album",
    title: "Album de l’artiste noté",
    metadata: "2002",
    rating: 4,
  },
  {
    reference: "track:one",
    kind: "track",
    title: "Titre annoté",
    metadata: "Album annoté",
    rating: 5,
  },
  {
    reference: "artist:one",
    kind: "artist",
    title: "Artiste annoté",
    metadata: "Fictional genre",
    rating: 2,
  },
];
const meta = {
  title: "Library/Ratings",
  component: RatedFilters,
  args: { kind: "all", minimum: 1, maximum: 5, onKind: () => {}, onRange: () => {} },
  render: (args) => {
    const [kind, setKind] = createSignal(args.kind),
      [range, setRange] = createSignal([args.minimum, args.maximum] as const);
    const visible = () =>
      items.filter(
        (item) =>
          (kind() === "all" ||
            { all: "", albums: "album", tracks: "track", artists: "artist", labels: "label" }[
              kind()
            ] === item.kind) &&
          (item.rating ?? 0) >= range()[0] &&
          (item.rating ?? 0) <= range()[1],
      );
    return (
      <>
        <RatedFilters
          {...args}
          kind={kind()}
          minimum={range()[0]}
          maximum={range()[1]}
          count={visible().length}
          onKind={setKind}
          onRange={(low, high) => batch(() => setRange([low, high]))}
        />
        <RatedResults
          grouped
          kind={kind()}
          albums={visible().filter((item) => item.kind === "album")}
          tracks={visible().filter((item) => item.kind === "track")}
          artists={visible().filter((item) => item.kind === "artist")}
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
          actions={() => undefined}
        />
      </>
    );
  },
} satisfies Meta<typeof RatedFilters>;
export default meta;
type Story = StoryObj<typeof meta>;
export const EntityKinds: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Artistes",
      "Albums",
      "Pistes",
    ]);
    await expect(c.getAllByText("Album", { exact: true })).toHaveLength(2);
    expect(c.queryByText("Note de l’artiste")).not.toBeInTheDocument();
    expect(c.getByText("Piste", { exact: true })).toBeInTheDocument();
    expect(c.getByText("Artiste", { exact: true })).toBeInTheDocument();
    for (const star of canvasElement.querySelectorAll(".rated-rating-bound .stars .selected svg")) {
      expect(getComputedStyle(star).stroke).toBe("none");
      expect(getComputedStyle(star).fill).not.toBe("none");
    }
    const emptyStar = canvasElement.querySelector(
      ".rated-rating-bound .stars button:not(.selected) svg",
    )!;
    expect(getComputedStyle(emptyStar).stroke).not.toBe("none");
    const count = canvasElement.querySelector(".selection-result-count")!;
    const lastBound = [...canvasElement.querySelectorAll(".rated-rating-bound")].at(-1)!;
    expect(
      lastBound.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(canvasElement.querySelector(".rating-summary")!.textContent).toContain("Artiste ");
    const summary = canvasElement.querySelector(".rating-summary")!;
    expect(getComputedStyle(summary).display).toBe("flex");
    expect(parseFloat(getComputedStyle(summary).columnGap)).toBeGreaterThan(0);
    for (const bound of canvasElement.querySelectorAll(".rated-rating-bound")) {
      const caption = bound.firstElementChild!.getBoundingClientRect();
      const stars = bound.lastElementChild!.getBoundingClientRect();
      expect(
        Math.abs(caption.top + caption.height / 2 - stars.top - stars.height / 2),
      ).toBeLessThan(1);
    }
    const select = async (name: string) => {
      await userEvent.click(c.getByRole("combobox", { name: "Type d’élément noté" }));
      await userEvent.click(within(document.body).getByRole("option", { name }));
    };
    await select("Pistes");
    await waitFor(() => expect(c.getByText("Piste", { exact: true })).toBeInTheDocument());
    expect(c.getByRole("img", { name: "Note : 5 sur 5" })).toBeInTheDocument();
    expect(canvasElement.querySelector(".album-title-link")).toHaveAttribute(
      "href",
      "#/track/track%3Aone",
    );
    await select("Artistes");
    await waitFor(() => expect(c.getByText("Artiste", { exact: true })).toBeInTheDocument());
    expect(c.getByRole("img", { name: "Note : 2 sur 5" })).toBeInTheDocument();
    expect(canvasElement.querySelector(".album-title-link")).toHaveAttribute(
      "href",
      "#/artist/artist%3Aone",
    );
    await select("Tout");
    expect(c.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Artistes",
      "Albums",
      "Pistes",
    ]);
    expect(c.getAllByText("Album", { exact: true })).toHaveLength(2);
    expect(c.getByText("Piste", { exact: true })).toBeInTheDocument();
    canvasElement.dataset.ratingsChecked = "passed";
  },
};
export const UnknownRating: Story = {
  render: () => (
    <RatedItemGrid
      items={[
        {
          reference: "track:unknown",
          kind: "track",
          title: "Unknown rating",
          metadata: "Fictional metadata",
        },
      ]}
      artwork={() => undefined}
      actions={() => undefined}
    />
  ),
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByText("Note indisponible")).toBeInTheDocument();
    expect(within(canvasElement).queryByRole("img", { name: /Note :/ })).not.toBeInTheDocument();
    canvasElement.dataset.ratingsChecked = "passed";
  },
};

export const FailedTracksKeepAlbums: Story = {
  render: () => (
    <RatedResults
      kind="all"
      albums={items.filter((item) => item.kind === "album")}
      tracks={[]}
      artists={[]}
      tracksPending={false}
      tracksError="Source indisponible"
      onRetry={() => {}}
      artwork={() => undefined}
      actions={() => undefined}
    />
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Source indisponible")).toBeInTheDocument();
    expect(c.getByText("Album annoté")).toBeInTheDocument();
    expect(c.getByRole("button", { name: "Réessayer" })).toBeEnabled();
    canvasElement.dataset.ratingsChecked = "passed";
  },
};

import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { PersonalCoverControls } from "../../../src/components/PersonalCoverControls";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { PersonalResults } from "../../../src/components/PersonalResults";
import type { PersonalItem } from "../../../src/library/personal-items";

const artist: PersonalItem = {
  reference: "artist:one",
  kind: "artist",
  title: "Artiste conservé",
  metadata: "Jazz",
  rating: 3,
};
const album: PersonalItem = {
  reference: "release:one",
  kind: "album",
  title: "Album conservé",
  metadata: "2000",
  rating: 4,
};
const track: PersonalItem = {
  reference: "track:one",
  kind: "track",
  title: "Titre chargé",
  metadata: "Album conservé",
  rating: 5,
};
const meta = {
  title: "Library/PersonalResults",
  component: PersonalResults,
  args: {
    mode: "ratings",
    kind: "all",
    artists: [artist],
    albums: [album],
    tracks: [],
    tracksPending: true,
    tracksError: "",
    onRetry: () => {},
    artwork: () => undefined,
    actions: () => undefined,
  },
  render: (args) => {
    const [pending, setPending] = createSignal(true);
    const [failure, setFailure] = createSignal("");
    const [tracks, setTracks] = createSignal<PersonalItem[]>([]);
    return (
      <>
        <PersonalResults
          {...args}
          tracks={tracks()}
          tracksPending={pending()}
          tracksError={failure()}
          onRetry={() => setFailure("")}
          artwork={() => undefined}
          actions={(item) => <button type="button">Lire {item.title}</button>}
        />
        <button
          type="button"
          onClick={() => {
            setTracks([track]);
            setPending(false);
          }}
        >
          Recevoir les titres
        </button>
        <button
          type="button"
          onClick={() => {
            setTracks([]);
            setFailure("Lecture indisponible");
          }}
        >
          Simuler un échec
        </button>
      </>
    );
  },
} satisfies Meta<typeof PersonalResults>;
export default meta;
type Story = StoryObj<typeof meta>;
export const RetainedArtistAndAlbumFocus: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const artistButton = c.getByRole("button", { name: "Lire Artiste conservé" });
    const albumButton = c.getByRole("button", { name: "Lire Album conservé" });
    for (const caption of ["Recevoir les titres", "Simuler un échec"]) {
      artistButton.focus();
      // Deliver a separate asynchronous result without moving the listener's keyboard focus.
      c.getByRole("button", { name: caption }).click();
      await Promise.resolve();
      expect(c.getByRole("button", { name: "Lire Artiste conservé" })).toBe(artistButton);
      expect(c.getByRole("button", { name: "Lire Album conservé" })).toBe(albumButton);
      expect(artistButton).toHaveFocus();
    }
    expect(c.getByText("Lecture indisponible")).toBeInTheDocument();
    expect(c.getByRole("button", { name: "Réessayer" })).toBeEnabled();
    canvasElement.dataset.personalResultsChecked = "passed";
  },
};

export const CoverEdits: Story = {
  render: (args) => {
    const [rating, setRating] = createSignal<number | null>(3);
    const [removed, remove] = createSignal(false);
    const ratedAlbum = { ...album, reference: "release:rated", title: "Horizons" };
    return (
      <PersonalResults
        {...args}
        mode="favourites"
        kind="albums"
        tracksPending={false}
        albums={removed() ? [ratedAlbum] : [ratedAlbum, album]}
        artwork={() => <div class="artwork real-art" />}
        actions={(item) =>
          item.reference === album.reference ? (
            <PersonalCoverControls
              mode="favourites"
              title={item.title}
              rating={null}
              onRating={() => {}}
              onRemove={() => remove(true)}
            />
          ) : (
            <PersonalCoverControls
              mode="ratings"
              title={item.title}
              rating={rating()}
              onRating={setRating}
              onRemove={() => {}}
            />
          )
        }
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const cover = canvasElement.querySelector(".album-cover")!;
    const overlay = canvas.getByRole("group", {
      name: "Modifier la note de Horizons",
    }).parentElement!;
    if (matchMedia("(any-hover: hover)").matches)
      expect(getComputedStyle(overlay).opacity).toBe("0");
    const fifth = canvas.getByRole("button", { name: "5 étoile(s)" });
    fifth.focus();
    expect(getComputedStyle(overlay).opacity).toBe("1");
    const rect = cover.getBoundingClientRect();
    const control = overlay.getBoundingClientRect();
    expect(Math.abs(control.left - rect.left - 6)).toBeLessThan(1);
    expect(Math.abs(rect.bottom - control.bottom - 6)).toBeLessThan(1);
    await userEvent.keyboard("{Enter}");
    expect(fifth).toHaveAttribute("aria-pressed", "true");
    const url = location.href;
    const heart = canvas.getByRole("button", { name: "Retirer Album conservé des favoris" });
    const favourite = heart.closest(".album-cover")!.getBoundingClientRect();
    heart.focus();
    expect(getComputedStyle(heart).pointerEvents).toBe("auto");
    const frame = heart.getBoundingClientRect();
    const glyph = heart.querySelector("svg")!.getBoundingClientRect();
    expect(Math.abs(frame.width - frame.height)).toBeLessThan(1);
    expect(Math.abs((frame.left + frame.right - glyph.left - glyph.right) / 2)).toBeLessThan(1);
    expect(Math.abs((frame.top + frame.bottom - glyph.top - glyph.bottom) / 2)).toBeLessThan(1);
    expect(Math.abs(frame.left - favourite.left - 8)).toBeLessThan(1);
    expect(Math.abs(favourite.bottom - frame.bottom - 8)).toBeLessThan(1);
    await userEvent.keyboard("{Enter}");
    expect(location.href).toBe(url);
    expect(canvas.queryByRole("link", { name: "Album conservé" })).toBeNull();
    canvasElement.dataset.personalCoverActionsChecked = "passed";
  },
};

export const CoverActionsStayBelowStickyHeader: Story = {
  render: (args) => (
    <section
      class="personal-selection-page"
      style={{ "overflow-y": "auto", height: "240px", width: "275px", "max-width": "100%" }}
    >
      <StickyHeader>Notes et favoris</StickyHeader>
      <PersonalResults
        {...args}
        kind="albums"
        tracksPending={false}
        albums={[album, { ...album, reference: "release:second", title: "Second album" }]}
        artwork={() => <div class="artwork real-art" />}
        actions={(item) => (
          <ListenLaterButtonView title={item.title} selected={false} onToggle={async () => {}} />
        )}
      />
    </section>
  ),
  play: ({ canvasElement }) => {
    const scroll = canvasElement.querySelector<HTMLElement>(".personal-selection-page")!;
    const header = scroll.querySelector("header")!;
    const bookmark = within(scroll).getByRole("button", {
      name: "Ajouter Album conservé à À écouter plus tard",
    });
    if (matchMedia("(hover: hover)").matches)
      expect(getComputedStyle(bookmark).pointerEvents).toBe("none");
    bookmark.focus({ preventScroll: true });
    const heading = header.getBoundingClientRect();
    const initial = bookmark.getBoundingClientRect();
    scroll.scrollTop = (initial.top + initial.bottom - heading.top - heading.bottom) / 2;
    const box = bookmark.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    expect(y).toBeGreaterThan(heading.top);
    expect(y).toBeLessThan(heading.bottom);
    expect(header.contains(document.elementFromPoint(x, y))).toBe(true);
    canvasElement.dataset.personalStickyChecked = "passed";
  },
};

export const SingleCentredLoader: Story = {
  render: (args) => (
    <main id="content" style={{ height: "min(68dvh, 560px)" }}>
      <section class="page result-page personal-selection-page">
        <StickyHeader>{args.mode === "favourites" ? "Favoris" : "Notes"}</StickyHeader>
        <PersonalResults
          {...args}
          artists={[]}
          albums={[]}
          catalogueActivity={() => true}
          cataloguePending
          tracksPending
        />
      </section>
    </main>
  ),
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = canvas.getByRole("main");
    const indicator = canvas.getByRole("status", { name: "Chargement…" });
    expect(canvas.getAllByRole("status")).toHaveLength(1);
    const spinner = indicator.querySelector(".spinner")!.getBoundingClientRect();
    const area = page.getBoundingClientRect();
    expect(
      Math.abs(spinner.left + spinner.width / 2 - area.left - page.clientWidth / 2),
    ).toBeLessThan(1);
    expect(Math.abs(spinner.top + spinner.height / 2 - area.top - area.height / 2)).toBeLessThan(1);
    expect(canvas.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
    canvasElement.dataset.personalLoaderChecked = "passed";
  },
};

export const SingleCentredFavouritesLoader: Story = {
  ...SingleCentredLoader,
  args: { mode: "favourites" },
};

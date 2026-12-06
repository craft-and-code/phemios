import { createMemo, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { PersonalCoverControls } from "../../../src/components/PersonalCoverControls";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { ArtistCard } from "../../../src/components/ArtistCard";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { CoverFavouriteButton } from "../../../src/components/CoverFavouriteButton";
import { CoverFlowView } from "../../../src/components/CoverFlowView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { CoverSize } from "../../../src/components/CoverSize";
import { LabelLogoView } from "../../../src/components/LabelLogoView";
import { PersonalFilters } from "../../../src/components/PersonalFilters";
import { TagsFilters } from "../../../src/components/TagsFilters";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { PersonalSortSelect } from "../../../src/components/PersonalSortSelect";
import { TaggedCardView } from "../../../src/components/TaggedCardView";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { PersonalResults } from "../../../src/components/PersonalResults";
import type { PersonalItem, PersonalKind } from "../../../src/library/personal-items";
import type { Album } from "../../../src/library/types";
import { createCoverPosition } from "../../../src/visualizer/cover-position";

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
    expect(c.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
    expect(canvasElement.querySelectorAll(".album-grid")).toHaveLength(1);
    expect(c.getByRole("img", { name: "Note : 3 sur 5" })).toBeInTheDocument();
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
              onFavourite={() => {
                remove(true);
              }}
            />
          ) : (
            <PersonalCoverControls
              mode="ratings"
              title={item.title}
              rating={rating()}
              onRating={setRating}
              onFavourite={() => {}}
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

export const RatingKeepsScrollPosition: Story = {
  render: (args) => {
    const [rating, setRating] = createSignal<number | null>(3);
    return (
      <main style={{ height: "300px", width: "100%" }}>
        <section class="page result-page personal-item-page personal-selection-page">
          <StickyHeader>Notes</StickyHeader>
          <PersonalResults
            {...args}
            kind="albums"
            tracksPending={false}
            albums={Array.from({ length: 60 }, (_, index) => ({
              ...album,
              reference: `release:notes-${index}`,
              title: `Album noté ${index + 1}`,
              rating: index === 30 ? rating() : 3,
            }))}
            artwork={() => <div class="artwork real-art" />}
            actions={(item) =>
              item.reference === "release:notes-30" ? (
                <PersonalCoverControls
                  mode="ratings"
                  title={item.title}
                  rating={item.rating ?? null}
                  onRating={(value) => queueMicrotask(() => setRating(value))}
                  onFavourite={() => {}}
                />
              ) : undefined
            }
          />
        </section>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const viewport = canvas.getByRole("main");
    const stars = () => canvas.getByRole("group", { name: "Modifier la note de Album noté 31" });
    const button = () => within(stars()).getByRole("button", { name: "5 étoile(s)" });
    const original = button();
    viewport.scrollTop +=
      original.getBoundingClientRect().top - viewport.getBoundingClientRect().top - 140;
    original.focus({ preventScroll: true });
    const top = viewport.scrollTop;
    expect(top).toBeGreaterThan(0);
    const location = original.getBoundingClientRect().top;
    await userEvent.click(original);
    await waitFor(() => expect(button()).toHaveAttribute("aria-pressed", "true"));
    expect(button()).toBe(original);
    expect(original.getBoundingClientRect().top).toBeCloseTo(location, 0);
    expect(viewport.scrollTop).toBeCloseTo(top, 0);
    canvasElement.dataset.ratingScrollChecked = "passed";
  },
};

export const RatingKeepsScrollPositionNarrow: Story = {
  ...RatingKeepsScrollPosition,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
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

function SizingExample(props: { mode: "ratings" | "favourites" | "tags"; title: string }) {
  const [compact, setCompact] = createSignal(false);
  const [size, setSize] = createSignal(100);
  const [saved, setSaved] = createSignal(100);
  const sizing = () => (
    <CoverSize value={size()} disabled={false} onPreview={setSize} onChange={setSaved} />
  );
  const actions = () => (
    <CatalogActions
      leading={<PersonalSortSelect value="added" reverse={false} onChange={() => {}} />}
      compact={compact()}
      reverse={false}
      onCompact={() => setCompact(!compact())}
      onReverse={() => {}}
    />
  );
  const [favourite, setFavourite] = createSignal(false);
  const trackWithFormat = { ...track, audioFormat: "2004 · FLAC · 44,1 kHz / 16 bits" };
  const artwork = () => (
    <div class="artwork real-art">
      <img
        alt=""
        src="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='64'%3E%3Crect width='64' height='64' fill='%23395d5f'/%3E%3C/svg%3E"
      />
    </div>
  );
  const albumWithFormat = { ...album, metadata: "", audioFormat: "2000 · FLAC · 96 kHz / 24 bits" };
  return (
    <section
      class={props.mode === "tags" ? "tags-page" : "personal-selection-page"}
      classList={{ "density-compact": compact() }}
      aria-label={props.title}
      style={{ "--album-cover-min": size() + "px", "margin-block-end": "24px" }}
    >
      <h2>{props.title}</h2>
      <output hidden data-saved-size={saved()} />
      {props.mode === "tags" ? (
        <>
          <StickyHeader separator={false}>
            <TagsFilters
              query=""
              selected={[]}
              vocabulary={[]}
              onSelect={() => {}}
              count={1}
              sizing={sizing()}
            >
              {actions()}
            </TagsFilters>
          </StickyHeader>
          <div class="album-grid tagged-grid">
            <TaggedCardView
              card={{
                reference: track.reference,
                label: track.title,
                kind: "track",
                cover: null,
                audioFormat: trackWithFormat.audioFormat,
              }}
              artwork={artwork()}
              actions={
                <CoverFavouriteButton
                  title={track.title}
                  selected={favourite()}
                  onToggle={(selected) => {
                    setFavourite(selected);
                  }}
                />
              }
            />
          </div>
        </>
      ) : (
        <>
          <StickyHeader separator={false}>
            <PersonalFilters
              mode={props.mode}
              kind="all"
              count={1}
              sizing={sizing()}
              onKind={() => {}}
              bounds={
                props.mode === "ratings" ? { minimum: 1, maximum: 5, onRange: () => {} } : undefined
              }
            >
              {actions()}
            </PersonalFilters>
          </StickyHeader>
          <PersonalResults
            mode={props.mode}
            kind="all"
            albums={[albumWithFormat]}
            artists={[]}
            tracks={[trackWithFormat]}
            tracksPending={false}
            tracksError=""
            onRetry={() => {}}
            artwork={artwork}
            actions={() => undefined}
          />
        </>
      )}
    </section>
  );
}

export const CoverSizesAndTrackMetadata: Story = {
  render: () => (
    <div style={{ "max-width": "400px" }}>
      <SizingExample mode="favourites" title="Favoris" />
      <SizingExample mode="ratings" title="Notes" />
      <SizingExample mode="tags" title="Étiquettes" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const name of ["Favoris", "Notes", "Étiquettes"]) {
      const section = canvas.getByRole("heading", { name }).closest("section")!;
      const view = within(section);
      const slider = view.getByRole("slider", { name: "Taille des pochettes" });
      expect(view.queryByRole("button", { name: /nouveautés/i })).toBeNull();
      const row = section.querySelector(".selection-filter-tools")!;
      const header = section.querySelector("header")!;
      const top = header.querySelector(".selection-filter-end")!;
      const actions = top.querySelector(".catalog-actions")!;
      const count = top.querySelector(".selection-result-count")!;
      expect(row.closest("header")).toBe(header);
      expect(getComputedStyle(header).borderBottomColor).toBe("rgba(0, 0, 0, 0)");
      expect(parseFloat(getComputedStyle(row).borderTopWidth)).toBeGreaterThan(0);
      expect(row.getBoundingClientRect().left).toBeCloseTo(header.getBoundingClientRect().left);
      expect(row.getBoundingClientRect().right).toBeCloseTo(header.getBoundingClientRect().right);
      expect(actions.getBoundingClientRect().bottom).toBeLessThanOrEqual(
        row.getBoundingClientRect().top,
      );
      expect(count.getBoundingClientRect().right).toBeLessThanOrEqual(
        actions.getBoundingClientRect().left,
      );
      if (name === "Étiquettes") {
        const heart = view.getByRole("button", { name: "Ajouter Titre chargé aux favoris" });
        heart.focus();
        expect(getComputedStyle(heart).opacity).toBe("1");
        await userEvent.keyboard("{Enter}");
        expect(heart).toHaveAttribute("aria-pressed", "true");
      }
      const cover = () => section.querySelector(".artwork")!.getBoundingClientRect();
      const image = section.querySelector(".artwork > img");
      const saved = section.querySelector("output[data-saved-size]")!;
      const grid = cover().width;
      for (const value of ["130", "180", "200", "210", "220", "230", "260"]) {
        fireEvent.input(slider, { target: { value } });
        expect(cover().width).toBeCloseTo(Number(value));
        expect(section.querySelector(".artwork > img")).toBe(image);
        expect(saved).toHaveAttribute("data-saved-size", "100");
      }
      fireEvent.change(slider, { target: { value: "260" } });
      expect(saved).toHaveAttribute("data-saved-size", "260");
      expect(section.querySelector(".artwork > img")).toBe(image);
      expect(cover().width).toBeGreaterThan(grid);
      expect(Math.abs(cover().width - cover().height)).toBeLessThan(1);
      await userEvent.click(view.getByRole("button", { name: "Liste compacte" }));
      const list = cover().width;
      fireEvent.input(slider, { target: { value: "100" } });
      expect(cover().width).toBeLessThan(list);
      expect(slider).toHaveValue("100");
      const line = view.getByText("2004 · FLAC · 44,1 kHz / 16 bits");
      if (name !== "Étiquettes") {
        const audio = view.getByText("2000 · FLAC · 96 kHz / 24 bits");
        expect(audio.closest(".album-title-link")?.querySelector(".album-year")).toBeNull();
      }
      expect(getComputedStyle(line).whiteSpace).toBe("nowrap");
      if (name === "Étiquettes") {
        const heart = view.getByRole("button", { name: "Retirer Titre chargé des favoris" });
        heart.focus();
        expect(getComputedStyle(heart).opacity).toBe("1");
        await userEvent.keyboard("{Enter}");
        expect(heart).toHaveAttribute("aria-pressed", "false");
        const kind = section.querySelector(".personal-entity-kind")!;
        expect(getComputedStyle(kind).color).not.toBe(getComputedStyle(line).color);
      }
      expect(line.getBoundingClientRect().right).toBeLessThanOrEqual(
        section.getBoundingClientRect().right,
      );
      expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth);
    }
    canvasElement.dataset.personalSizingChecked = "passed";
  },
};

export const ListCoverCorners: Story = {
  render: () => {
    const [played, setPlayed] = createSignal("");
    function Actions(props: { reference: string; title: string; mode?: "ratings" | "favourites" }) {
      return (
        <>
          <ListenLaterButtonView title={props.title} selected={false} onToggle={async () => {}} />
          <CoverPlayView
            reference={props.reference}
            title={props.title}
            onPlay={async () => {
              setPlayed(props.reference);
            }}
          />
          <QueueAppendView
            reference={props.reference}
            title={props.title}
            class="cover-play play-action cover-queue-append"
            onAppend={async () => 1}
          />
          {props.mode && (
            <PersonalCoverControls
              mode={props.mode}
              title={props.title}
              rating={3}
              onRating={() => {}}
              onFavourite={() => {}}
            />
          )}
        </>
      );
    }
    return (
      <>
        <section class="density-compact rated-page" style={{ "--album-cover-min": "104px" }}>
          <div class="album-grid">
            <AlbumCardView
              href="#/album/release:one"
              title="Album noté"
              year="2020"
              artwork={<div class="artwork real-art" />}
              actions={<Actions reference="release:one" title="Album noté" mode="ratings" />}
            />
            <TaggedCardView
              card={{
                reference: "track:one",
                label: "Piste étiquetée",
                kind: "track",
                cover: null,
              }}
              artwork={<div class="artwork real-art" />}
              actions={<Actions reference="track:one" title="Piste étiquetée" mode="favourites" />}
            />
          </div>
        </section>
        <div class="artist-presentations-editorial">
          <ArtistCard
            view="editorial"
            name="Groupe"
            href="#/artist/artist:one"
            metadata="Metal"
            albumCount={3}
            fallback={<div class="artist-presentation-fallback" />}
            play={null}
            pictureActions={<Actions reference="artist:one" title="Groupe" mode="favourites" />}
          />
        </div>
        <output aria-label="Référence lue">{played()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    for (const title of ["Album noté", "Piste étiquetée", "Groupe"]) {
      const play = c.getByRole("button", { name: "Lire " + title });
      const cover = play.parentElement!;
      const row = cover.closest("article")!;
      const actions = [
        cover.querySelector(".cover-listen-later")!,
        play,
        cover.querySelector(".cover-queue-append")!,
        cover.querySelector(".cover-favourite, .personal-cover-controls"),
      ];
      row.querySelector<HTMLElement>("a:not([tabindex='-1'])")!.focus();
      expect(getComputedStyle(play).opacity).toBe("1");
      for (const button of cover.querySelectorAll("button.cover-play")) {
        expect(getComputedStyle(button).borderRadius).toBe("5px");
      }
      const box = cover.getBoundingClientRect();
      const [later, start, add, annotation] = actions.map((node) => node?.getBoundingClientRect());
      expect(add!.left).toBeLessThan(start!.left);
      expect(add!.top).toBeCloseTo(start!.top, 0);
      expect(later!.left).toBeCloseTo(start!.left, 0);
      expect(later!.top).toBeGreaterThan(start!.bottom);
      for (const rect of [later!, start!, add!]) {
        expect(rect.left).toBeGreaterThanOrEqual(box.left);
        expect(rect.right).toBeLessThanOrEqual(box.right);
        expect(rect.top).toBeGreaterThanOrEqual(box.top);
        expect(rect.bottom).toBeLessThanOrEqual(box.bottom);
      }
      expect(annotation!.left).toBeCloseTo(add!.left, 0);
      expect(annotation!.right).toBeLessThan(later!.left);
    }
    const playArtist = c.getByRole("button", { name: "Lire Groupe" });
    await userEvent.click(playArtist);
    expect(c.getByLabelText("Référence lue")).toHaveTextContent("artist:one");
    canvasElement.dataset.listCoverCornersChecked = "passed";
  },
};

export const CoverFlowFavourite: Story = {
  decorators: [
    (Story) => (
      <div style={{ height: "600px", display: "flex" }}>
        <Story />
      </div>
    ),
  ],
  render: () => {
    const [favourite, setFavourite] = createSignal(false);
    const position = createCoverPosition();
    return (
      <CoverFlowView
        albums={[{ reference: "release:one", title: "Horizons", year: 2026 } as Album]}
        position={position}
        reverse={false}
        artwork={() => <div class="artwork real-art" />}
        source={() => null}
        actions={(row) => (
          <>
            <QueueAppendView
              reference={row.reference}
              title={row.title}
              class="cover-play play-action cover-queue-append"
              onAppend={async () => 1}
            />
            <CoverPlayView reference={row.reference} title={row.title} onPlay={async () => {}} />
            <CoverFavouriteButton
              title={row.title}
              selected={favourite()}
              onToggle={(selected) => {
                setFavourite(selected);
              }}
            />
            <ListenLaterButtonView title={row.title} selected={false} onToggle={async () => {}} />
          </>
        )}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Ajouter Horizons aux favoris" });
    const cover = button.closest(".cover-flow-card.central")!;
    button.focus();
    expect(getComputedStyle(button).opacity).toBe("1");
    expect(getComputedStyle(button).borderRadius).toBe("5px");
    const bounds = cover.getBoundingClientRect();
    const corner = button.getBoundingClientRect();
    expect(corner.left - bounds.left).toBeCloseTo(8, 0);
    expect(bounds.bottom - corner.bottom).toBeCloseTo(8, 0);
    const add = cover.querySelector(".cover-queue-append")!.getBoundingClientRect(),
      play = cover.querySelector("[data-play-reference]")!.getBoundingClientRect(),
      later = cover.querySelector(".cover-listen-later")!.getBoundingClientRect();
    for (const gap of [
      add.left - bounds.left,
      add.top - bounds.top,
      bounds.right - play.right,
      play.top - bounds.top,
      bounds.right - later.right,
      bounds.bottom - later.bottom,
    ])
      expect(gap).toBeCloseTo(8, 0);
    expect(add.right).toBeLessThan(play.left);
    expect(corner.right).toBeLessThan(later.left);
    await userEvent.keyboard(" ");
    expect(canvas.getByRole("button", { name: "Retirer Horizons des favoris" })).toBe(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    canvasElement.dataset.coverFlowFavouriteChecked = "passed";
  },
};

export const RatedLabels: Story = {
  render: (args) => {
    const rated = args.mode === "ratings";
    const label: PersonalItem = {
      reference: "label:emeraude",
      kind: "label",
      title: "Label Émeraude — Éditions et archives sonores",
      metadata: "",
      rating: 4,
      createdAt: 100,
    };
    const [kind, setKind] = createSignal<PersonalKind>("all"),
      [minimum, setMinimum] = createSignal(1),
      [maximum, setMaximum] = createSignal(5),
      [query, setQuery] = createSignal(""),
      [reverse, setReverse] = createSignal(false),
      [score, setScore] = createSignal<number | null>(4),
      [favourite, setFavourite] = createSignal(true);
    const albums = [
      album,
      ...[2, 3].map((i) => ({ ...album, reference: `release:${i}`, title: `Album ${i}` })),
    ];
    const tracks = [
      track,
      ...[2, 3].map((i) => ({ ...track, reference: `track:${i}`, title: `Titre ${i}` })),
    ];
    const filter = (rows: PersonalItem[]) =>
      rows.filter(
        (row) =>
          row.rating != null &&
          row.rating >= minimum() &&
          row.rating <= maximum() &&
          row.title.toLocaleLowerCase().includes(query().toLocaleLowerCase()),
      );
    const artists = () => filter([artist]),
      editions = () => filter(albums),
      songs = () => filter(tracks),
      labels = () => filter([{ ...label, rating: score() }]).filter(() => rated || favourite());
    const count = createMemo(() =>
      kind() === "all"
        ? artists().length + editions().length + songs().length + labels().length
        : kind() === "labels"
          ? labels().length
          : kind() === "artists"
            ? artists().length
            : kind() === "albums"
              ? editions().length
              : songs().length,
    );
    const logo = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="240" height="120"><rect width="240" height="120" rx="12" fill="#247865"/><text x="120" y="76" text-anchor="middle" fill="white" font-family="sans-serif" font-size="52">É</text></svg>')}`;
    return (
      <section class="page">
        <PersonalFilters
          mode={args.mode}
          kind={kind()}
          onKind={setKind}
          count={count()}
          bounds={
            rated
              ? {
                  minimum: minimum(),
                  maximum: maximum(),
                  onRange: (lo, hi) => {
                    setMinimum(lo);
                    setMaximum(hi);
                  },
                }
              : undefined
          }
        >
          <button type="button" aria-pressed={reverse()} onClick={() => setReverse(!reverse())}>
            Ordre inverse
          </button>
        </PersonalFilters>
        <input
          aria-label={rated ? "Rechercher dans les notes" : "Rechercher dans les favoris"}
          type="search"
          value={query()}
          onInput={(event) => setQuery(event.currentTarget.value)}
        />
        <PersonalResults
          {...args}
          kind={kind()}
          artists={artists()}
          albums={editions()}
          tracks={songs()}
          labels={labels()}
          tracksPending={false}
          sort="alphabetical"
          reverse={reverse()}
          artwork={(item) =>
            item.kind === "label" ? (
              <div class="artwork real-art label-card-artwork">
                <LabelLogoView name={item.title} url={logo} large />
              </div>
            ) : (
              <div class="artwork real-art" />
            )
          }
          actions={(item) =>
            item.kind === "label" ? (
              <PersonalCoverControls
                mode={args.mode}
                title={item.title}
                rating={score()}
                onRating={setScore}
                favourite={favourite()}
                onFavourite={setFavourite}
              />
            ) : undefined
          }
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      body = within(canvasElement.ownerDocument.body);
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(8);
    const label = canvasElement.querySelector(
      '.album-title-link[href="#/label/label%3Aemeraude"]',
    )!;
    expect(label).toHaveAttribute("href", "#/label/label%3Aemeraude");
    expect(canvas.getByRole("img", { name: /Logo de Label Émeraude/ })).toBeVisible();
    const reversing = canvas.getByRole("button", { name: "Ordre inverse" });
    await userEvent.click(reversing);
    expect(reversing).toHaveFocus();
    expect(canvasElement.querySelector('.album-title-link[href="#/label/label%3Aemeraude"]')!).toBe(
      label,
    );
    await userEvent.click(canvas.getByRole("combobox", { name: "Type d’élément noté" }));
    await userEvent.click(body.getByRole("option", { name: "Labels" }));
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(1);
    expect(canvas.getByText("Label", { exact: true })).toBeVisible();
    const edit = canvas.getByRole("group", { name: /Modifier la note de Label Émeraude/ });
    const fifth = within(edit).getByRole("button", { name: "5 étoile(s)" });
    fifth.focus();
    await userEvent.keyboard("{Enter}");
    expect(canvas.getByRole("img", { name: "Note : 5 sur 5" })).toBeVisible();
    const search = canvas.getByRole("searchbox", { name: "Rechercher dans les notes" });
    await userEvent.type(search, "absent");
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(0);
    await userEvent.clear(search);
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(1);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.ratedLabelsChecked = "passed";
  },
};

export const FavouriteLabels: Story = {
  ...RatedLabels,
  args: { mode: "favourites" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(8);
    expect(canvasElement.querySelector(".rating-summary")).toBeNull();
    expect(canvas.queryByText("Note minimale")).not.toBeInTheDocument();
    await userEvent.click(canvas.getByRole("combobox", { name: "Type de favori" }));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", { name: "Labels" }),
    );
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(1);
    expect(
      canvasElement.querySelector('.album-title-link[href="#/label/label%3Aemeraude"]'),
    ).not.toBeNull();
    const heart = canvas.getByRole("button", { name: /Retirer Label Émeraude.*des favoris/ });
    expect(heart).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(heart);
    await waitFor(() => expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(0));
    expect(canvasElement.querySelector(".result-count")).toHaveTextContent("0 résultat(s)");
    expect(canvas.getByText("Aucun label dans cette sélection.")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.favouriteLabelsChecked = "passed";
  },
};

export const InitialNotesLayout: Story = {
  render: (args) => {
    const [artists, setArtists] = createSignal<PersonalItem[]>([]),
      [albums, setAlbums] = createSignal<PersonalItem[]>([]),
      [tracks, setTracks] = createSignal<PersonalItem[]>([]);
    const [initial, setInitial] = createSignal(true),
      [pending, setPending] = createSignal(true);
    return (
      <>
        <PersonalResults
          {...args}
          mode="ratings"
          artists={artists()}
          albums={albums()}
          tracks={tracks()}
          cataloguePending={pending()}
          tracksPending={pending()}
          initialPending={initial()}
          actions={(item) => <button>Lire {item.title}</button>}
        />
        <button onClick={() => setArtists([artist])}>Recevoir les artistes</button>
        <button onClick={() => setAlbums([album])}>Recevoir les albums</button>
        <button
          onClick={() => {
            setTracks([track]);
            setPending(false);
            setInitial(false);
          }}
        >
          Recevoir la dernière réponse
        </button>
        <button onClick={() => setPending(true)}>Actualiser les notes</button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(0);
    await userEvent.click(c.getByRole("button", { name: "Recevoir les artistes" }));
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(0);
    await userEvent.click(c.getByRole("button", { name: "Recevoir les albums" }));
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(0);
    await userEvent.click(c.getByRole("button", { name: "Recevoir la dernière réponse" }));
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(3);
    const card = c.getByRole("button", { name: "Lire Album conservé" });
    card.focus();
    const top = card.getBoundingClientRect().top;
    c.getByRole("button", { name: "Actualiser les notes" }).click();
    expect(c.getByRole("button", { name: "Lire Album conservé" })).toBe(card);
    expect(card).toHaveFocus();
    expect(card.getBoundingClientRect().top).toBe(top);
  },
};

export const InitialTrackFailure: Story = {
  render: (args) => {
    const [pending, setPending] = createSignal(true);
    return (
      <>
        <PersonalResults
          {...args}
          mode="ratings"
          artists={[artist]}
          albums={[]}
          tracks={[]}
          tracksPending={pending()}
          initialPending={pending()}
          tracksError={pending() ? "" : "Lecture indisponible"}
          actions={(item) => <button>Lire {item.title}</button>}
        />
        <button onClick={() => setPending(false)}>Terminer en erreur</button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("button", { name: "Lire Artiste conservé" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Terminer en erreur" }));
    expect(canvas.getByRole("button", { name: "Lire Artiste conservé" })).toBeVisible();
    expect(canvas.getByText("Lecture indisponible")).toBeVisible();
    expect(canvas.getByRole("button", { name: "Réessayer" })).toBeEnabled();
    expect(canvasElement.querySelector('[role="status"]')).toBeNull();
    canvasElement.dataset.initialFailureChecked = "passed";
  },
};

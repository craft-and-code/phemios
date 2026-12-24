import { PersonalCoverControls } from "../../../src/components/PersonalCoverControls";
import { CircularPlaybackActionsView } from "../../../src/components/CircularPlaybackActionsView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { ArtistCard } from "../../../src/components/ArtistCard";
import { Icon } from "../../../src/components/Icon";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { createSignal } from "solid-js";
import demoPhoto from "../fixtures/artist-magazine-photo.png";
const image = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400"><defs><linearGradient id="a" x2="1" y2="1"><stop stop-color="#264247"/><stop offset="1" stop-color="#151718"/></linearGradient></defs><rect width="400" height="400" fill="url(#a)"/><circle cx="200" cy="150" r="58" fill="#819586"/><path d="M80 400V300a120 100 0 0 1 240 0v100" fill="#516a65"/></svg>')}`;
const meta = {
  title: "Catalog/ArtistCard",
  component: ArtistCard,
  args: {
    view: "discography",
    name: "The Northern Lights",
    href: "#/artist/fictional",
    metadata: "Post-rock · Islande",
    albumCount: 8,
    image,
    logo: `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80"><text x="4" y="62" fill="white" font-family="serif" font-weight="bold" font-size="64">NORTH</text></svg>')}`,
    fallback: <Icon name="users" />,
    play: (
      <button class="icon-button cover-play" aria-label="Lire The Northern Lights">
        <Icon name="play" />
      </button>
    ),
    children: (
      <div class="artist-presentation-thumbnails">
        {["First", "Beyond", "Tomorrow"].map((title) => (
          <div class="artist-album-preview">
            <a href={`#/album/${title}`} title={title}>
              <img class="artwork" src={image} alt={title} />
            </a>
          </div>
        ))}
      </div>
    ),
  },
  render: (args) => (
    <ArtistCard
      {...args}
      play={
        <CircularPlaybackActionsView
          play={args.play}
          append={
            <QueueAppendView
              reference="artist:example"
              title="The Northern Lights"
              onAppend={async () => 12}
            />
          }
        />
      }
    />
  ),
  decorators: [
    (Story) => (
      <div style={{ "max-width": "1400px" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ArtistCard>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Discography: Story = {
  args: {
    view: "discography",
    children: (
      <div class="artist-presentation-thumbnails">
        {["First", "Beyond"].map((title) => (
          <div class="artist-album-preview">
            <a href={`#/album/${title}`} title={title}>
              <img class="artwork" src={image} alt={title} />
            </a>
          </div>
        ))}
      </div>
    ),
  },
  decorators: [
    (Story) => (
      <div style={{ height: "540px", width: "340px" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const play = within(canvasElement).getByRole("button", { name: "Lire The Northern Lights" });
    const add = within(canvasElement).getByRole("button", {
      name: "Ajouter The Northern Lights à la suite",
    });
    expect(add).toBeVisible();
    expect(getComputedStyle(add).opacity).toBe("1");
    const badge = add.getBoundingClientRect();
    expect(badge.width).toBe(22);
    expect(badge.right).toBeLessThanOrEqual(
      canvasElement.querySelector(".artist-presentation")!.getBoundingClientRect().right,
    );
    await userEvent.click(add);
    expect(add).toHaveClass("download-complete");
    expect(getComputedStyle(play).cursor).toBe("pointer");
    await userEvent.click(play);
    const button = play.getBoundingClientRect();
    expect(
      play.contains(
        canvasElement.ownerDocument.elementFromPoint(
          button.left + button.width / 2,
          button.top + button.height / 2,
        ),
      ),
    ).toBe(true);
    const card = canvasElement.querySelector(".artist-presentation")!;
    const bounds = card.getBoundingClientRect();
    const bottom = canvasElement.ownerDocument.elementFromPoint(
      bounds.left + bounds.width / 2,
      bounds.bottom - 4,
    );
    expect(bottom?.closest("a")?.getAttribute("href")).toBe("#/artist/fictional");
    const picture = canvasElement.querySelector(".artist-presentation-picture")!;
    expect(picture.getBoundingClientRect().height).toBeGreaterThan(
      card.getBoundingClientRect().height * 0.8,
    );
    expect(
      within(canvasElement).getByRole("img", { name: "Logo de The Northern Lights" }),
    ).toBeVisible();
    const albums = canvasElement.querySelectorAll(".artist-album-preview");
    expect(albums).toHaveLength(2);
    for (const album of albums)
      expect(album.getBoundingClientRect().width).toBeGreaterThan(
        card.getBoundingClientRect().width * 0.4,
      );
    const first = albums[0]!.getBoundingClientRect(),
      second = albums[1]!.getBoundingClientRect();
    expect(second.left - first.right).toBeLessThanOrEqual(16);
  },
};
export const Editorial: Story = {
  args: { view: "editorial" },
  decorators: [
    (Story) => (
      <ul class="artist-presentations artist-presentations-editorial" style={{ width: "1000px" }}>
        <li>
          <Story />
        </li>
      </ul>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("button", { name: "Lire The Northern Lights" })).toBeNull();
    expect(
      canvas.queryByRole("button", { name: "Ajouter The Northern Lights à la suite" }),
    ).toBeNull();
    expect(canvas.getAllByRole("link")).toHaveLength(5);
    const card = canvasElement.querySelector(".artist-presentation")!;
    const picture = card.querySelector(".artist-presentation-picture")!;
    const row = card.getBoundingClientRect(),
      photo = picture.getBoundingClientRect();
    expect(photo.width).toBeGreaterThan(row.width * 0.3);
    expect(Math.abs(photo.height - row.height)).toBeLessThanOrEqual(2);
    const covers = [...card.querySelectorAll(".artist-album-preview .artwork")];
    expect(covers.filter((cover) => cover.getClientRects().length)).toHaveLength(3);
    for (const cover of covers) {
      const rect = cover.getBoundingClientRect();
      expect(Math.abs(rect.width - rect.height)).toBeLessThanOrEqual(2);
      expect(rect.height).toBeGreaterThan(row.height * 0.6);
      expect(rect.height).toBeLessThan(row.height * 0.8);
      expect(
        Math.abs((rect.top + rect.bottom) / 2 - (row.top + row.bottom) / 2),
      ).toBeLessThanOrEqual(2);
    }
    (card.querySelector(".artist-presentation-name") as HTMLElement).focus();
    expect(getComputedStyle(card.querySelector("h2")!).color).toBe(
      getComputedStyle(card).borderTopColor,
    );
  },
};
export const VerticalGallery: Story = {
  args: { ...Discography.args },
  decorators: [
    (_Story, context) => (
      <div class="artist-featured-library artist-gallery-sizing">
        <div>
          <div
            class="library-results"
            style={{
              width: `${Number(context.parameters.galleryWidth ?? 1000)}px`,
              height: `${Number(context.parameters.galleryHeight ?? 580)}px`,
              flex: "none",
            }}
          >
            <ul class="artist-presentations artist-presentations-discography">
              {Array.from(
                { length: Number(context.parameters.galleryCount ?? 6) },
                (_, index) => index,
              ).map(() => (
                <li>
                  <ArtistCard
                    {...meta.args}
                    view="discography"
                    play={
                      <CircularPlaybackActionsView
                        play={
                          <CoverPlayView
                            reference="artist:fictional"
                            title="The Northern Lights"
                            onPlay={async () => {}}
                          />
                        }
                        append={
                          <QueueAppendView
                            reference="artist:fictional"
                            title="The Northern Lights"
                            onAppend={async () => 8}
                          />
                        }
                      />
                    }
                  >
                    <div class="artist-presentation-thumbnails">
                      {["First", "Beyond"].map((title) => (
                        <div class="artist-album-preview">
                          <a href={`#/album/${title}`} title={title}>
                            <img class="artwork" src={image} alt={title} />
                          </a>
                        </div>
                      ))}
                    </div>
                  </ArtistCard>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const cards = canvasElement.querySelectorAll(".artist-presentation"),
      grid = canvasElement.querySelector(".artist-presentations")!,
      scroller = canvasElement.querySelector(".library-results")!;
    expect(cards).toHaveLength(6);
    expect(getComputedStyle(scroller).scrollSnapType).toBe("y mandatory");
    for (const card of cards) {
      const rect = card.getBoundingClientRect();
      expect(rect.width).toBeGreaterThan(grid.getBoundingClientRect().width * 0.3);
      expect(Math.abs(rect.height - scroller.getBoundingClientRect().height)).toBeLessThanOrEqual(
        2,
      );
      expect(getComputedStyle(card.parentElement!).scrollSnapStop).toBe("always");
      for (const cover of card.querySelectorAll(".artist-album-preview .artwork"))
        expect(cover.getBoundingClientRect().width).toBeGreaterThan(rect.width * 0.4);
      const logo = card.querySelector(".artist-presentation-logo img")!;
      expect(getComputedStyle(logo).filter).toContain("grayscale(1)");
      expect(getComputedStyle(logo).filter).not.toContain("brightness");
    }
    const rowDistance =
      cards[3]!.getBoundingClientRect().top - cards[0]!.getBoundingClientRect().top;
    expect(
      Math.abs(rowDistance - scroller.getBoundingClientRect().height - 20),
    ).toBeLessThanOrEqual(2);
    canvasElement.dataset.gallerySizingChecked = "passed";
  },
};

/** Measure the actual production container: no width inferred from the physical display. */
function checkGallerySize(canvasElement: HTMLElement, proportional: boolean) {
  const scroller = canvasElement.querySelector<HTMLElement>(".library-results")!,
    grid = canvasElement.querySelector<HTMLElement>(".artist-presentations")!,
    cards = [...canvasElement.querySelectorAll<HTMLElement>(".artist-presentation")],
    area = scroller.getBoundingClientRect(),
    row = grid.getBoundingClientRect(),
    first = cards[0]!.getBoundingClientRect(),
    columns = cards.filter(
      (card) => Math.abs(card.getBoundingClientRect().top - first.top) < 1,
    ).length;
  const legacyColumns = Math.floor((row.width + 20) / 300);
  if (proportional) {
    expect(first.width / area.height).toBeGreaterThanOrEqual(0.48);
    expect(columns).toBeLessThan(legacyColumns);
  } else {
    expect(columns).toBe(legacyColumns);
    expect(Math.abs(first.width - (row.width - (columns - 1) * 20) / columns)).toBeLessThan(1);
  }
  expect(scroller.scrollWidth).toBeLessThanOrEqual(scroller.clientWidth);
  for (const card of cards) {
    const rect = card.getBoundingClientRect();
    expect(Math.abs(rect.height - area.height)).toBeLessThanOrEqual(2);
    expect(rect.left).toBeGreaterThanOrEqual(row.left);
    expect(rect.right).toBeLessThanOrEqual(row.right + 1);
    const covers = card.querySelectorAll(".artist-album-preview .artwork");
    expect(covers).toHaveLength(2);
    expect(card.querySelector(".artist-presentation-play .cover-play")).not.toBeNull();
    for (const cover of covers) {
      const bounds = cover.getBoundingClientRect();
      expect(Math.abs(bounds.width - bounds.height)).toBeLessThan(2);
      expect(bounds.right).toBeLessThanOrEqual(rect.right);
    }
  }
  canvasElement.dataset.gallerySizingChecked = "passed";
}
export const LargeVerticalGallery: Story = {
  ...VerticalGallery,
  parameters: { galleryWidth: 2200, galleryHeight: 1000, galleryCount: 12 },
  play: ({ canvasElement }) => checkGallerySize(canvasElement, true),
};
export const UltraWideVerticalGallery: Story = {
  ...VerticalGallery,
  parameters: { galleryWidth: 2800, galleryHeight: 800, galleryCount: 12 },
  play: ({ canvasElement }) => checkGallerySize(canvasElement, true),
};
export const DesktopVerticalGallery: Story = {
  ...VerticalGallery,
  parameters: { galleryWidth: 1600, galleryHeight: 900, galleryCount: 12 },
  play: ({ canvasElement }) => checkGallerySize(canvasElement, false),
};
export const WideShortVerticalGallery: Story = {
  ...VerticalGallery,
  parameters: { galleryWidth: 2200, galleryHeight: 500, galleryCount: 12 },
  play: ({ canvasElement }) => checkGallerySize(canvasElement, false),
};

export const NarrowEditorial: Story = {
  args: { view: "editorial" },
  decorators: [
    (Story) => (
      <ul class="artist-presentations artist-presentations-editorial" style={{ width: "640px" }}>
        <li>
          <Story />
        </li>
      </ul>
    ),
  ],
  play: async ({ canvasElement }) => {
    const card = canvasElement.querySelector(".artist-presentation")!;
    const row = card.getBoundingClientRect();
    const covers = [...card.querySelectorAll(".artist-album-preview .artwork")].filter(
      (cover) => cover.getClientRects().length,
    );
    expect(covers).toHaveLength(2);
    const photo = card.querySelector(".artist-presentation-picture")!.getBoundingClientRect();
    expect(photo.width).toBeGreaterThan(row.width * 0.3);
    expect(within(canvasElement).queryAllByRole("button")).toHaveLength(0);
    for (const cover of covers) {
      const bounds = cover.getBoundingClientRect();
      expect(bounds.right).toBeLessThanOrEqual(row.right);
      expect(Math.abs(bounds.width - bounds.height)).toBeLessThanOrEqual(2);
    }
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
  },
};

export const CompactEditorial: Story = {
  args: { view: "editorial" },
  decorators: [
    (Story) => (
      <ul class="artist-presentations artist-presentations-editorial" style={{ width: "560px" }}>
        <li>
          <Story />
        </li>
      </ul>
    ),
  ],
  play: ({ canvasElement }) => {
    const card = canvasElement.querySelector(".artist-presentation")!;
    const covers = [...card.querySelectorAll(".artist-album-preview .artwork")].filter(
      (cover) => cover.getClientRects().length,
    );
    expect(covers).toHaveLength(1);
    expect(within(canvasElement).queryAllByRole("button")).toHaveLength(0);
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth);
    expect(covers[0]!.getBoundingClientRect().right).toBeLessThanOrEqual(
      card.getBoundingClientRect().right,
    );
  },
};

export const PhotoZoom: Story = {
  render: (args) => (
    <>
      <div
        style={{
          display: "grid",
          "grid-template-columns": "repeat(2, minmax(0, 1fr))",
          gap: "12px",
          height: "380px",
          "max-width": "680px",
          "margin-bottom": "12px",
        }}
      >
        <ArtistCard {...args} view="discography" image={demoPhoto} zoomPhoto />
        <ArtistCard {...args} view="discography" name="Example Artist" image={image} />
      </div>
      <ul class="artist-presentations artist-presentations-editorial">
        <li>
          <ArtistCard {...args} view="editorial" image={demoPhoto} zoomPhoto />
        </li>
      </ul>
    </>
  ),
  play: ({ canvasElement }) => {
    const pictures = canvasElement.querySelectorAll(".artist-presentation-picture > a > img");
    expect(pictures).toHaveLength(3);
    for (const picture of pictures) {
      expect(getComputedStyle(picture).objectFit).toBe("cover");
      expect(getComputedStyle(picture).objectPosition).toBe("50% 25%");
      const frame = picture.parentElement!.getBoundingClientRect();
      const bounds = picture.getBoundingClientRect();
      expect(bounds.width).toBeCloseTo(frame.width, 0);
      expect(bounds.height).toBeCloseTo(frame.height, 0);
    }
    canvasElement.dataset.artistPhotoZoomChecked = "passed";
  },
};

export const SidebarEditorial: Story = {
  args: { view: "editorial" },
  decorators: [
    (Story) => (
      <ul class="artist-presentations artist-presentations-editorial" style={{ width: "152px" }}>
        <li>
          <Story />
        </li>
      </ul>
    ),
  ],
  play: ({ canvasElement }) => {
    const card = canvasElement.querySelector(".artist-presentation")!;
    const title = card.querySelector("h2")!.getBoundingClientRect();
    expect(title.width).toBeGreaterThan(64);
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
    canvasElement.dataset.sidebarEditorialChecked = "passed";
  },
};

export const SingleAlbum: Story = {
  decorators: Discography.decorators ?? [],
  args: {
    albumCount: 1,
    bookmark: (
      <ListenLaterButtonView title="The Northern Lights" selected onToggle={async () => {}} />
    ),
    children: (
      <div class="artist-presentation-thumbnails">
        <div class="artist-album-preview">
          <a href="#/album/First">
            <img class="artwork" src={image} alt="First" />
          </a>
          <CoverPlayView reference="release:First" title="First" onPlay={async () => {}} />
          <ListenLaterButtonView title="First" selected={false} onToggle={async () => {}} />
        </div>
      </div>
    ),
  },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvasElement.querySelector(".artist-presentation-name small")).toHaveTextContent(
      /^1 album$/,
    );
    expect(canvas.queryByRole("button", { name: "Lire The Northern Lights" })).toBeNull();
    expect(
      canvas.queryByRole("button", { name: "Retirer The Northern Lights de À écouter plus tard" }),
    ).toBeNull();
    const cover = canvas.getByRole("link", { name: "First" });
    expect(cover).toBeVisible();
    for (const name of ["Lire First", "Ajouter First à À écouter plus tard"]) {
      const button = canvas.getByRole("button", { name });
      button.focus();
      const bounds = button.getBoundingClientRect();
      expect(
        canvasElement.ownerDocument
          .elementFromPoint(bounds.left + bounds.width / 2, bounds.top + bounds.height / 2)
          ?.closest("button"),
      ).toBe(button);
    }
    canvasElement.dataset.singleAlbumActionsChecked = "passed";
  },
};

export const EditorialAlbumPlayback: Story = {
  args: { view: "editorial" },
  decorators: Editorial.decorators ?? [],
  render: (args) => {
    const [starts, setStarts] = createSignal("");
    const [favourites, setFavourites] = createSignal<Record<string, boolean>>({ First: true });
    const titles = () =>
      args.view === "discography" ? ["First", "Beyond"] : ["First", "Beyond", "Tomorrow"];
    return (
      <>
        <ArtistCard {...args}>
          <div class="artist-presentation-thumbnails">
            {titles().map((title) => (
              <div class="artist-album-preview">
                <a href={`#/album/${title}`} title={title}>
                  <img class="artwork" src={image} alt={title} />
                </a>
                <PersonalCoverControls
                  mode="favourites"
                  title={title}
                  rating={null}
                  favourite={favourites()[title] ?? false}
                  onRating={() => {}}
                  onFavourite={(selected) => {
                    setFavourites((previous) => ({ ...previous, [title]: selected }));
                  }}
                />
                <ListenLaterButtonView title={title} selected={false} onToggle={async () => {}} />
                <CoverPlayView
                  reference={`release:${title}`}
                  title={title}
                  onPlay={async () => {
                    setStarts(title);
                  }}
                />
                <QueueAppendView
                  reference={`release:${title}`}
                  title={title}
                  class="cover-play play-action cover-queue-append"
                  onAppend={async () => 1}
                />
              </div>
            ))}
          </div>
        </ArtistCard>
        <output aria-label="Requested album">{starts()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    if (canvasElement.querySelector(".artist-presentation-editorial"))
      expect(canvas.queryByRole("button", { name: "Lire The Northern Lights" })).toBeNull();
    expect(
      getComputedStyle(canvas.getByRole("button", { name: "Retirer First des favoris" })).opacity,
    ).toBe("1");
    const titles =
      canvasElement.querySelectorAll(".artist-album-preview").length === 2
        ? ["First", "Beyond"]
        : ["First", "Beyond", "Tomorrow"];
    for (const title of titles) {
      const button = canvas.getByRole("button", { name: `Lire ${title}` });
      const preview = button.closest(".artist-album-preview")!;
      const cover = preview.getBoundingClientRect(),
        bounds = button.getBoundingClientRect();
      const later = preview.querySelector(".cover-listen-later")!.getBoundingClientRect(),
        add = preview.querySelector(".cover-queue-append")!.getBoundingClientRect();
      expect(Math.abs(bounds.right - cover.right + 8)).toBeLessThan(1);
      expect(Math.abs(bounds.top - cover.top - 8)).toBeLessThan(1);
      expect(Math.abs(add.left - cover.left - 8)).toBeLessThan(1);
      expect(Math.abs(add.top - bounds.top)).toBeLessThan(1);
      expect(Math.abs(later.right - bounds.right)).toBeLessThan(1);
      expect(Math.abs(later.bottom - cover.bottom + 8)).toBeLessThan(1);
      expect(later.top).toBeGreaterThan(bounds.bottom);
      const favourite = preview.querySelector<HTMLButtonElement>(".cover-favourite")!;
      const heart = favourite.getBoundingClientRect();
      expect(favourite.tagName).toBe("BUTTON");
      expect(Math.abs(heart.left - cover.left - 8)).toBeLessThan(1);
      expect(Math.abs(heart.bottom - cover.bottom + 8)).toBeLessThan(1);
      expect([heart.width, heart.height]).toEqual([bounds.width, bounds.height]);
      expect(heart.right).toBeLessThan(later.left);
      const selected = favourite.getAttribute("aria-pressed") === "true";
      const requested = canvas.getByLabelText("Requested album").textContent;
      favourite.focus();
      expect(getComputedStyle(favourite).opacity).toBe("1");
      expect(
        favourite.contains(
          canvasElement.ownerDocument.elementFromPoint(
            heart.left + heart.width / 2,
            heart.top + heart.height / 2,
          ),
        ),
      ).toBe(true);
      await userEvent.keyboard("{Enter}");
      expect(favourite).toHaveAttribute("aria-pressed", String(!selected));
      expect(canvas.getByLabelText("Requested album").textContent).toBe(requested);
      await userEvent.click(favourite);
      expect(favourite).toHaveAttribute("aria-pressed", String(selected));
      expect([add.width, add.height, later.width, later.height]).toEqual([
        bounds.width,
        bounds.height,
        bounds.width,
        bounds.height,
      ]);
      button.focus();
      expect(getComputedStyle(button).opacity).toBe("1");
      expect(
        button.contains(
          canvasElement.ownerDocument.elementFromPoint(
            bounds.left + bounds.width / 2,
            bounds.top + bounds.height / 2,
          ),
        ),
      ).toBe(true);
      await userEvent.click(button);
      expect(canvas.getByLabelText("Requested album")).toHaveTextContent(title);
      expect(button).toHaveAttribute("data-play-reference", `release:${title}`);
      expect(preview.querySelector("a")).toHaveAttribute("href", `#/album/${title}`);
    }
    canvasElement.dataset.albumFavouritesChecked = "passed";
  },
};

export const DiscographyAlbumFavourites: Story = {
  ...EditorialAlbumPlayback,
  args: { view: "discography" },
  decorators: Discography.decorators ?? [],
};

export const DiscographyAlbumFavouritesNarrow: Story = {
  ...DiscographyAlbumFavourites,
  decorators: [
    (Story) => (
      <div style={{ height: "540px", width: "280px" }}>
        <Story />
      </div>
    ),
  ],
};

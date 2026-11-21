import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fireEvent, userEvent, within, waitFor } from "storybook/test";
import { createSignal, For, Show } from "solid-js";
import { createCoverPosition } from "../../../src/visualizer/cover-position";
import { CoverSize } from "../../../src/components/CoverSize";
import { CoverFlowView } from "../../../src/components/CoverFlowView";
import { CoverFavouriteButton } from "../../../src/components/CoverFavouriteButton";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import type { Album } from "../../../src/library/types";
import { CollectionAlbumsView } from "../../../src/components/CollectionAlbumsView";
import { CollectionManagerToolbar } from "../../../src/components/CollectionManagerToolbar";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { createViewSession } from "../../../src/navigation/view-session";
import type { AccountSession } from "../../../src/library/server";

const owner: AccountSession = {
  server: "fixture",
  account: { id: "fixture", username: "fixture", role: "admin" },
};
function Contents(props: {
  waiting?: boolean;
  navigation?: boolean;
  longCatalogue?: boolean;
  manager?: boolean;
}) {
  const [waiting, setWaiting] = createSignal(props.waiting ?? false);
  const [detail, setDetail] = createSignal(false);
  const [opened, setOpened] = createSignal(!props.manager);
  const [opening, setOpening] = createSignal(false);
  const collectionName = props.manager
    ? "Une très longue collection d’albums à parcourir sans faire grandir le header"
    : "Horizons";
  const session = createViewSession();
  const display = session.collectionDisplay(owner, "local", "collection-fixture", false);
  const [size, setSize] = createSignal(110);
  const [favourites, setFavourites] = createSignal<string[]>([]);
  const favourite = (row: Album) => (
    <CoverFavouriteButton
      title={row.title}
      selected={favourites().includes(row.reference)}
      onToggle={(selected) => {
        setFavourites((current) =>
          selected ? [...current, row.reference] : current.filter((ref) => ref !== row.reference),
        );
      }}
    />
  );
  const titles = props.longCatalogue
    ? [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"].flatMap((letter) =>
        Array.from({ length: 6 }, (_, index) => `${letter} ${index + 1}`),
      )
    : ["Horizons", "Lointains", "Rencontres", "Voyages"];
  const albums = titles.map(
    (title, n) => ({ title, reference: `release:fixture-${n}`, year: 2026 }) as Album,
  );
  const artwork = () => (
    <div class="artwork real-art">
      <img
        alt=""
        src={
          "data:image/svg+xml," +
          encodeURIComponent(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#36504d"/><circle cx="100" cy="100" r="65" fill="none" stroke="#b8c8a0"/><text x="100" y="105" text-anchor="middle" fill="white">HORIZONS</text></svg>',
          )
        }
      />
    </div>
  );
  return (
    <>
      <main id="content" style={{ height: "740px", width: "100%" }}>
        <section
          class="page result-page personal-page collections-page"
          onClick={(event) => {
            if (!props.navigation || event.defaultPrevented) return;
            const link = (event.target as Element).closest('a[href^="#/album/"]');
            if (!link) return;
            event.preventDefault();
            setDetail(true);
          }}
        >
          <Show
            when={opened()}
            fallback={
              <>
                <StickyHeader>
                  <CollectionManagerToolbar
                    kind="smart"
                    reverse={false}
                    compact={false}
                    editing={false}
                    waiting={opening()}
                    canCreate={true}
                    onKind={() => {}}
                    onReverse={() => {}}
                    onCompact={() => {}}
                    onCreate={() => {}}
                  />
                </StickyHeader>
                <Show
                  when={opening()}
                  fallback={
                    <button type="button" onClick={() => setOpening(true)}>
                      Ouvrir la collection
                    </button>
                  }
                >
                  <button
                    type="button"
                    onClick={() => {
                      setOpened(true);
                      setOpening(false);
                    }}
                  >
                    Recevoir la collection
                  </button>
                </Show>
              </>
            }
          >
            <Show
              when={!detail()}
              fallback={
                <a
                  href="#/collections"
                  onClick={(event) => {
                    event.preventDefault();
                    setDetail(false);
                  }}
                >
                  Collections
                </a>
              }
            >
              <CollectionAlbumsView
                name={collectionName}
                onBack={() => setOpened(false)}
                albums={waiting() ? [] : albums}
                sizing={
                  <CoverSize
                    value={size()}
                    disabled={display.presentation() === "cover-flow"}
                    onChange={setSize}
                  />
                }
                grid={(rows) => (
                  <div class="album-grid" style={{ "--album-cover-min": `${size()}px` }}>
                    <For each={rows}>
                      {(row) => (
                        <AlbumCardView
                          href={props.navigation ? `#/album/${row.reference}` : "#"}
                          reference={row.reference}
                          title={row.title}
                          year="2026"
                          artwork={artwork()}
                          actions={favourite(row)}
                        />
                      )}
                    </For>
                  </div>
                )}
                flow={(rows, position, reverse) => (
                  <CoverFlowView
                    albums={rows}
                    position={position}
                    reverse={reverse}
                    artwork={artwork}
                    source={() => null}
                    actions={favourite}
                  />
                )}
                loading={props.waiting ?? false}
                error=""
                display={display}
              />
            </Show>
          </Show>
        </section>
      </main>
      {props.waiting && (
        <button type="button" onClick={() => setWaiting(false)}>
          Recevoir les albums
        </button>
      )}
    </>
  );
}
const meta = {
  title: "Library/CollectionContents",
  render: () => <Contents />,
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const SingleLoadingIndicator: Story = {
  render: () => <Contents waiting />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const loaders = c.getAllByRole("status", { name: "Chargement…" });
    expect(loaders).toHaveLength(1);
    expect(c.queryByText("Aucun album dans cette sélection.")).toBeNull();
    const spinner = loaders[0]!.querySelector(".spinner")!.getBoundingClientRect();
    const scroller = c.getByRole("main").getBoundingClientRect();
    const header = canvasElement.querySelector(".page-sticky-header")!.getBoundingClientRect();
    const content = canvasElement
      .querySelector(".collection-album-content")!
      .getBoundingClientRect();
    expect(spinner.x + spinner.width / 2).toBeCloseTo(content.x + content.width / 2, 0);
    expect(
      Math.abs(spinner.y + spinner.height / 2 - (header.bottom + scroller.bottom) / 2),
    ).toBeLessThan(24);
    await userEvent.click(c.getByRole("button", { name: "Recevoir les albums" }));
    expect(c.queryByRole("status", { name: "Chargement…" })).toBeNull();
    expect(c.getByRole("link", { name: /^Horizons/ })).toBeVisible();
    canvasElement.dataset.singleCollectionLoader = "passed";
  },
};

export const Presentations: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      first = () => canvasElement.querySelector(".album-card")!.getBoundingClientRect();
    const grid = first();
    const heart = c.getByRole("button", { name: /Horizons (aux|des) favoris/ });
    heart.focus();
    expect(getComputedStyle(heart).opacity).toBe("1");
    await userEvent.keyboard("{Enter}");
    expect(heart).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(c.getByRole("button", { name: "Liste compacte" }));
    expect(c.getByRole("button", { name: "Retirer Horizons des favoris" })).toBeEnabled();
    const row = first(),
      width = canvasElement.querySelector(".album-grid")!.getBoundingClientRect().width;
    expect(row.width).toBeGreaterThan(width - 2);
    expect(row.height).toBeLessThan(grid.height * 0.75);
    const cover = canvasElement.querySelector(".album-cover .artwork")!.getBoundingClientRect();
    expect(cover.width).toBeGreaterThan(80);
    expect(cover.width).toBeLessThanOrEqual(112);
    expect(Math.abs(cover.width - cover.height)).toBeLessThan(1);
    const slider = c.getByRole("slider", { name: "Taille des pochettes" });
    expect(slider).toBeEnabled();
    const header = canvasElement.querySelector("header.collection-browse-header")!;
    expect(header.contains(slider)).toBe(false);
    const tools = canvasElement.querySelector(".selection-filter-tools")!;
    const sizing = canvasElement.querySelector(".cover-size-control")!.getBoundingClientRect();
    const cards = canvasElement.querySelector(".album-grid")!.getBoundingClientRect();
    const separator = tools.getBoundingClientRect().top;
    expect(sizing.top - separator).toBeCloseTo(13, 0);
    expect(cards.top - sizing.bottom).toBeCloseTo(33, 0);
    expect(sizing.left).toBeCloseTo(cards.left, 0);
    fireEvent.input(slider, { target: { value: "190" } });
    const resized = canvasElement.querySelector(".album-cover .artwork")!.getBoundingClientRect();
    expect(slider).toHaveValue("190");
    // Narrow rows cap artwork width to leave room for the title.
    if (width > 560) expect(resized.width).toBeGreaterThan(cover.width + 50);
    else expect(resized.width).toBeGreaterThanOrEqual(cover.width);
    await userEvent.click(c.getByRole("button", { name: "Cover Flow" }));
    expect(slider).toBeDisabled();
    await waitFor(() =>
      expect(canvasElement.querySelector(".cover-flow-card.central")).not.toBeNull(),
    );
    const flow = canvasElement.querySelector<HTMLElement>(".cover-flow-card.central")!;
    const retainedHeart = within(flow).getByRole("button", {
      name: "Retirer Horizons des favoris",
    });
    retainedHeart.focus();
    await userEvent.keyboard("{Enter}");
    expect(retainedHeart).toHaveAttribute("aria-pressed", "false");
    const alphabet = canvasElement.querySelector(".cover-flow-alphabet")!;
    expect([...alphabet.querySelectorAll("button")].map((b) => b.textContent).join("")).toBe(
      "#ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    );
    expect(
      within(alphabet as HTMLElement).getByRole("button", { name: "A · Aucun album" }),
    ).toBeDisabled();
    await userEvent.click(
      within(alphabet as HTMLElement).getByRole("button", { name: "V · Voyages" }),
    );
    expect(canvasElement.querySelector(".cover-flow-title")).toHaveTextContent("Voyages");
    const browse = c.getByRole("slider", { name: "Parcourir les pochettes" }) as HTMLInputElement;
    const rail = alphabet.getBoundingClientRect();
    const range = browse.getBoundingClientRect();
    expect(getComputedStyle(browse).appearance).not.toBe("none");
    expect(range.height).toBe(3);
    expect(range.left).toBeCloseTo(rail.left, 0);
    expect(range.right).toBeCloseTo(rail.right, 0);
    const current = alphabet.querySelector('[aria-current="true"]')!.getBoundingClientRect();
    const inset = parseFloat(getComputedStyle(alphabet).paddingInlineStart);
    const thumb =
      range.left + inset + (browse.valueAsNumber / Number(browse.max)) * (range.width - inset * 2);
    expect(thumb).toBeGreaterThanOrEqual(current.left);
    expect(thumb).toBeLessThanOrEqual(current.right);
    const stage = canvasElement.querySelector(".cover-flow-stage")!.getBoundingClientRect();
    expect(stage.height).toBeGreaterThan(350);
    await waitFor(() => {
      const image = canvasElement
        .querySelector(".cover-flow-card.central .artwork")!
        .getBoundingClientRect();
      expect(image.width).toBeGreaterThan(Math.min(240, stage.width * 0.35));
    });
    expect(stage.bottom).toBeLessThanOrEqual(
      canvasElement.querySelector("main")!.getBoundingClientRect().bottom,
    );
    canvasElement.dataset.collectionContentsChecked = "passed";
  },
};

export const RetainedAcrossLayouts: Story = {
  render: () => <Contents longCatalogue />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const mode = (name: string) => canvas.getByRole("button", { name });
    const main = canvas.getByRole("main");
    const target = () => canvas.getByRole("link", { name: /^T 1/ }).closest(".album-card")!;
    const inView = () => {
      const row = target().getBoundingClientRect();
      const header = main.querySelector("header")!.getBoundingClientRect();
      expect(row.top).toBeGreaterThanOrEqual(header.bottom - 1);
      expect(row.bottom).toBeLessThanOrEqual(main.getBoundingClientRect().bottom + 1);
    };

    const sizing = canvas.getByRole("group", { name: "Taille des pochettes" });
    main.scrollTo({ top: 100, behavior: "instant" });
    const stickyTop = sizing.getBoundingClientRect().top;
    main.scrollTo({ top: 240, behavior: "instant" });
    expect(main.scrollTop).toBeGreaterThan(100);
    expect(sizing.getBoundingClientRect().top).toBeCloseTo(stickyTop, 0);
    expect(stickyTop).toBeGreaterThanOrEqual(main.getBoundingClientRect().top);
    main.scrollTo({ top: 0, behavior: "instant" });

    await userEvent.click(mode("Cover Flow"));
    await userEvent.click(mode("T · T 1"));
    await userEvent.click(mode("Liste compacte"));
    await waitFor(inView);

    await userEvent.click(mode("Cover Flow"));
    expect(main.querySelector(".cover-flow-title")).toHaveTextContent("T 1");
    await userEvent.click(mode("Cover Flow"));
    await waitFor(inView);

    await userEvent.click(mode("Liste compacte"));
    await waitFor(inView);
    expect(main.scrollTop).toBeGreaterThan(0);
    main.scrollTo({ top: 0, behavior: "instant" });
    const first = canvas.getByRole("link", { name: /^A 1/ }).closest(".album-card")!;
    expect(first.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      main.querySelector("header")!.getBoundingClientRect().bottom - 1,
    );
    expect(first.getBoundingClientRect().bottom).toBeLessThan(main.getBoundingClientRect().bottom);
    canvasElement.dataset.catalogueLayoutChecked = "passed";
  },
};

export const RetainedAcrossLayoutsNarrow: Story = {
  ...RetainedAcrossLayouts,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const Narrow = {
  ...Presentations,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Story;

export const ReturnFromAlbum: Story = {
  render: () => <Contents navigation />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const presentation = (name: string) => c.getByRole("button", { name });
    const visitAlbum = async (link: HTMLElement) => {
      await userEvent.click(link);
      expect(c.queryByRole("button", { name: "Cover Flow" })).toBeNull();
      await userEvent.click(c.getByRole("link", { name: "Collections" }));
    };

    await visitAlbum(c.getByRole("link", { name: /^Horizons/ }));
    expect(c.queryByRole("button", { name: "Vue en grille" })).toBeNull();
    expect(presentation("Liste compacte")).toHaveAttribute("aria-pressed", "false");
    expect(presentation("Cover Flow")).toHaveAttribute("aria-pressed", "false");

    await userEvent.click(presentation("Liste compacte"));
    await visitAlbum(c.getByRole("link", { name: /^Rencontres/ }));
    expect(presentation("Liste compacte")).toHaveAttribute("aria-pressed", "true");

    await userEvent.click(presentation("Cover Flow"));
    await userEvent.click(presentation("Inverser l’ordre alphabétique"));
    const stage = c.getByRole("region", { name: "Cover Flow" });
    await userEvent.click(within(stage).getByRole("button", { name: "R · Rencontres" }));
    await waitFor(() =>
      expect(
        stage
          .querySelector<HTMLElement>(".cover-flow-card.central")
          ?.style.getPropertyValue("--offset"),
      ).toBe("0"),
    );
    await visitAlbum(
      within(stage.querySelector<HTMLElement>(".cover-flow-card.central")!).getByRole("link", {
        name: "Rencontres",
      }),
    );
    expect(presentation("Cover Flow")).toHaveAttribute("aria-pressed", "true");
    expect(presentation("Inverser l’ordre alphabétique")).toHaveAttribute("aria-pressed", "true");
    expect(canvasElement.querySelector(".cover-flow-card.central a")).toHaveAccessibleName(
      "Rencontres",
    );
    canvasElement.dataset.collectionReturnChecked = "passed";
  },
};

export const ReturnFromAlbumNarrow: Story = {
  ...ReturnFromAlbum,
  decorators: Narrow.decorators,
};

export const SidebarCoverFlow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "200px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Cover Flow" }));
    const stage = canvasElement.querySelector(".cover-flow-stage")!.getBoundingClientRect();
    const cover = canvasElement.querySelector(".cover-flow-card.central")!.getBoundingClientRect();
    expect(cover.width).toBeGreaterThan(stage.width / 2);
    expect(cover.left).toBeGreaterThanOrEqual(stage.left - 1);
    expect(cover.right).toBeLessThanOrEqual(stage.right + 1);
    canvasElement.dataset.sidebarCoverFlowChecked = "passed";
  },
};

export const PagedCoverFlow: Story = {
  render: () => {
    const initial = [{ title: "Alpha", reference: "release:alpha", year: 2026 }] as Album[];
    const other = [
      { title: "Voyages", reference: "release:trailing-v", year: 2026 },
      { title: "Zénith", reference: "release:zenith", year: 2026 },
    ] as Album[];
    const [albums, setAlbums] = createSignal(initial);
    const [landing, setLanding] = createSignal<{ reference: string }>();
    return (
      <main style={{ height: "540px", width: "360px", "max-width": "100%" }}>
        <CoverFlowView
          albums={albums()}
          position={createCoverPosition()}
          reverse={false}
          availableLetters={["A", "V", "Z"]}
          onLetter={(letter) => {
            if (letter !== "Z") return false;
            requestAnimationFrame(() => {
              setAlbums(other);
              setLanding({ reference: other[1]!.reference });
            });
            return true;
          }}
          landing={landing}
          artwork={() => <div class="artwork" />}
          source={() => null}
          actions={() => null}
        />
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText("Zénith")).toBeNull();
    const button = canvas.getByRole("button", { name: "Aller à la lettre Z" });
    button.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() =>
      expect(canvasElement.querySelector(".cover-flow-title")).toHaveTextContent("Zénith"),
    );
    const current = canvas.getByRole("button", { name: "Z · Zénith" });
    expect(current).toBe(button);
    expect(current).toHaveFocus();
    expect(current).toHaveAttribute("aria-current", "true");
    canvasElement.dataset.pagedCoverFlowChecked = "passed";
  },
};

export const HorizontalGesture: Story = {
  ...PagedCoverFlow,
  play: async ({ canvasElement }) => {
    const carousel = canvasElement.querySelector(".cover-flow")!;
    const stage = carousel.querySelector(".cover-flow-stage")!;
    const startingRoute = location.href;
    for (const deltaX of [-100, 100, -100, 100]) {
      const gesture = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX });
      stage.dispatchEvent(gesture);
      expect(gesture.defaultPrevented).toBe(true);
    }
    expect(getComputedStyle(carousel).overscrollBehaviorX).toBe("contain");
    expect(location.href).toBe(startingRoute);
    canvasElement.dataset.coverFlowWheelChecked = "passed";
  },
};

export const HeaderKeepsItsHeight: Story = {
  render: () => <Contents manager />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = () => canvasElement.querySelector(".page-sticky-header")!.getBoundingClientRect();
    const manager = bar();
    const open = () =>
      userEvent.click(canvas.getByRole("button", { name: "Ouvrir la collection" }));
    const receive = () =>
      userEvent.click(canvas.getByRole("button", { name: "Recevoir la collection" }));
    const create = canvas.getByRole("button", { name: "Créer une collection" });
    await open();
    expect(bar().height).toBeCloseTo(manager.height, 0);
    create.focus();
    expect(create).not.toHaveFocus();
    await receive();
    const separator = canvasElement.querySelector(".selection-filter-tools")!;
    const detail = bar();
    expect(detail.top).toBeCloseTo(manager.top, 0);
    expect(separator.getBoundingClientRect().top + 1).toBeCloseTo(manager.bottom, 0);
    expect(detail.right).toBeCloseTo(manager.right, 0);
    expect(canvas.getByRole("slider", { name: "Taille des pochettes" })).toBeVisible();
    const title = canvas.getByRole("heading", { name: /Une très longue collection/ });
    expect(title.getBoundingClientRect().bottom).toBeLessThan(
      separator.getBoundingClientRect().top,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Retour aux collections" }));
    expect(bar().bottom).toBeCloseTo(manager.bottom, 0);
    await open();
    await receive();
    await userEvent.click(canvas.getByRole("button", { name: "Cover Flow" }));
    expect(
      canvasElement.querySelector(".selection-filter-tools")!.getBoundingClientRect().top + 1,
    ).toBeCloseTo(manager.bottom, 0);
    await userEvent.click(canvas.getByRole("button", { name: "Cover Flow" }));
    canvasElement.dataset.collectionHeaderChecked = "passed";
  },
};

export const HeaderKeepsItsHeightNarrow: Story = {
  ...HeaderKeepsItsHeight,
  decorators: Narrow.decorators,
};

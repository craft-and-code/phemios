import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { createSignal, For, Show } from "solid-js";
import { createCoverPosition } from "../../../src/visualizer/cover-position";
import { CoverFlowView } from "../../../src/components/CoverFlowView";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import type { Album } from "../../../src/library/types";
import { CollectionAlbumsView } from "../../../src/components/CollectionAlbumsView";
import { createViewSession } from "../../../src/navigation/view-session";
import type { AccountSession } from "../../../src/library/server";

const owner: AccountSession = {
  server: "fixture",
  account: { id: "fixture", username: "fixture", role: "admin" },
};
function Contents(props: { waiting?: boolean; navigation?: boolean; longCatalogue?: boolean }) {
  const [waiting, setWaiting] = createSignal(props.waiting ?? false);
  const [detail, setDetail] = createSignal(false);
  const session = createViewSession();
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
          class="page result-page personal-page"
          onClick={(event) => {
            if (!props.navigation || event.defaultPrevented) return;
            const link = (event.target as Element).closest('a[href^="#/album/"]');
            if (!link) return;
            event.preventDefault();
            setDetail(true);
          }}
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
              name="Horizons"
              albums={waiting() ? [] : albums}
              grid={(rows) => (
                <div class="album-grid">
                  <For each={rows}>
                    {(row) => (
                      <AlbumCardView
                        href={props.navigation ? `#/album/${row.reference}` : "#"}
                        reference={row.reference}
                        title={row.title}
                        year="2026"
                        artwork={artwork()}
                        actions={null}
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
                  actions={() => null}
                />
              )}
              loading={props.waiting ?? false}
              error=""
              display={session.collectionDisplay(owner, "local", "collection-fixture", false)}
            />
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
    await userEvent.click(c.getByRole("button", { name: "Liste compacte" }));
    const row = first(),
      width = canvasElement.querySelector(".album-grid")!.getBoundingClientRect().width;
    expect(row.width).toBeGreaterThan(width - 2);
    expect(row.height).toBeLessThan(grid.height * 0.75);
    const cover = canvasElement.querySelector(".album-cover .artwork")!.getBoundingClientRect();
    expect(cover.width).toBeGreaterThan(80);
    expect(cover.width).toBeLessThanOrEqual(112);
    expect(Math.abs(cover.width - cover.height)).toBeLessThan(1);
    await userEvent.click(c.getByRole("button", { name: "Cover Flow" }));
    await waitFor(() =>
      expect(canvasElement.querySelector(".cover-flow-card.central")).not.toBeNull(),
    );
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

    await userEvent.click(mode("Cover Flow"));
    await userEvent.click(mode("T · T 1"));
    await userEvent.click(mode("Liste compacte"));
    await waitFor(inView);

    await userEvent.click(mode("Cover Flow"));
    expect(main.querySelector(".cover-flow-title")).toHaveTextContent("T 1");
    await userEvent.click(mode("Vue en grille"));
    await waitFor(inView);
    canvasElement.dataset.catalogueLayoutChecked = "passed";
  },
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
    expect(presentation("Vue en grille")).toHaveAttribute("aria-pressed", "true");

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

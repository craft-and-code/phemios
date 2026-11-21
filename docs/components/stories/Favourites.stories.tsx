import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { CoverSize } from "../../../src/components/CoverSize";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { PersonalSortSelect } from "../../../src/components/PersonalSortSelect";
import { PersonalFilters } from "../../../src/components/PersonalFilters";
import { PersonalResults } from "../../../src/components/PersonalResults";
import { CollectionCoverActionsView } from "../../../src/components/CollectionCoverActionsView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { PersonalCoverControls } from "../../../src/components/PersonalCoverControls";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { Icon } from "../../../src/components/Icon";
import type { PersonalItem, PersonalKind } from "../../../src/library/personal-items";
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
      [played, setPlayed] = createSignal(""),
      [grouped, setGrouped] = createSignal(false);
    const visible = () =>
      items.filter(
        (item) =>
          kind() === "all" ||
          {
            all: "",
            artists: "artist",
            albums: "album",
            tracks: "track",
            collections: "",
            labels: "label",
          }[kind()] === item.kind,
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
        <button type="button" aria-pressed={grouped()} onClick={() => setGrouped(!grouped())}>
          Sections séparées par type
        </button>
        <PersonalResults
          mode="favourites"
          kind={kind()}
          grouped={grouped()}
          sort="alphabetical"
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
    expect(c.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
    expect(canvasElement.querySelectorAll(".album-grid")).toHaveLength(1);
    const labels = [...canvasElement.querySelectorAll(".personal-entity-kind")];
    expect(labels.map((label) => label.textContent)).toEqual(["Album", "Artiste", "Piste"]);
    const accent = getComputedStyle(labels[0]!).color;
    expect(labels.every((label) => getComputedStyle(label).color === accent)).toBe(true);
    expect(accent).not.toBe(getComputedStyle(canvasElement.querySelector(".album-year")!).color);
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
      ["Pistes", "Piste", "track%3Aone"],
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
    expect(c.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
    const group = c.getByRole("button", { name: "Sections séparées par type" });
    await userEvent.click(group);
    expect(c.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent)).toEqual([
      "Artistes",
      "Albums",
      "Pistes",
    ]);
    await userEvent.click(group);
    expect(c.queryAllByRole("heading", { level: 2 })).toHaveLength(0);
    canvasElement.dataset.favouritesChecked = "passed";
  },
};
export const AllKindsNarrow: Story = {
  ...AllKinds,
  decorators: [
    (Story) => (
      <section style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </section>
    ),
  ],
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
      within(canvasElement).getByText("Aucune piste favorite dans cette sélection."),
    ).toBeInTheDocument();
    expect(
      within(canvasElement).queryByText("Aucune piste notée dans cette sélection."),
    ).not.toBeInTheDocument();
    canvasElement.dataset.favouritesChecked = "passed";
  },
};

export const CollectionFilter: Story = {
  render: () => {
    const [kind, setKind] = createSignal<PersonalKind>("all");
    const [compact, setCompact] = createSignal(false);
    const [coverSize, setCoverSize] = createSignal(150);
    const [opened, setOpened] = createSignal("");
    const [request, setRequest] = createSignal("");
    const [later, setLater] = createSignal(false);
    const collection = {
      id: "sunday",
      name: "Musique du dimanche",
      covers: [],
      kind: "smart",
      revision: "a".repeat(32),
      createdAt: 1,
      expression: "genre:Jazz",
      can_restore_rule: false,
      favourite: true,
    } as const satisfies import("../../../src/library/collection-card-actions").FavouriteCollection;
    const [collections, setCollections] = createSignal([collection]);
    return (
      <section
        class="page personal-item-page result-page personal-selection-page favourites-page"
        style={{ "--album-cover-min": coverSize() + "px" }}
        classList={{ "density-compact": compact() }}
      >
        <StickyHeader separator={false}>
          <PersonalFilters
            mode="favourites"
            kind={kind()}
            onKind={setKind}
            sizing={<CoverSize value={coverSize()} disabled={false} onChange={setCoverSize} />}
          >
            <CatalogActions
              leading={<PersonalSortSelect value="added" reverse={false} onChange={() => {}} />}
              reverse={false}
              onReverse={() => {}}
              compact={compact()}
              onCompact={() => setCompact(!compact())}
            >
              <div class="selection-collection">
                <button
                  class="icon-button"
                  aria-label="Créer une collection depuis cette sélection"
                >
                  <Icon name="library" />
                </button>
              </div>
            </CatalogActions>
          </PersonalFilters>
        </StickyHeader>
        <PersonalResults
          mode="favourites"
          kind={kind()}
          artists={[]}
          tracks={[]}
          albums={items.slice(1, 2)}
          tracksPending={false}
          tracksError=""
          onRetry={() => {}}
          artwork={() => (
            <div class="artwork real-art" role="img" aria-label="Pochette de l’album favori">
              <span class="cover-fallback">
                <Icon name="disc" />
              </span>
            </div>
          )}
          actions={(album) => (
            <PersonalCoverControls
              mode="favourites"
              title={album.title}
              rating={null}
              onRating={() => {}}
              onFavourite={() => {}}
            />
          )}
          collections={
            kind() === "collections" || (kind() === "all" && collections().length)
              ? {
                  rows: collections(),
                  supported: true,
                  artwork: () => undefined,
                  onOpen: setOpened,
                  coverActions: (row) => (
                    <CollectionCoverActionsView
                      row={{ ...row, listen_later: later() }}
                      reference={row.id}
                      canPlay
                      canMark
                      onPlay={async () => {
                        setRequest(`play-${row.id}`);
                      }}
                      onFavourite={async () => {
                        setCollections([]);
                      }}
                      onListenLater={async () => {
                        setLater(!later());
                      }}
                      append={(className) => (
                        <QueueAppendView
                          reference={row.id}
                          title={row.name}
                          class={className}
                          onAppend={async () => {
                            setRequest(`append-${row.id}`);
                            return 1;
                          }}
                        />
                      )}
                    />
                  ),
                }
              : undefined
          }
        />
        <output aria-label="Collection ouverte">{opened()}</output>
        <output aria-label="Commande de lecture">{request()}</output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const collection = () =>
      canvas.getByRole("button", { name: "Voir les albums de Musique du dimanche" });
    const choose = async (value: string) => {
      await userEvent.click(canvas.getByRole("combobox", { name: "Type de favori" }));
      await userEvent.click(within(document.body).getByRole("option", { name: value }));
    };
    expect(canvas.queryByRole("heading", { name: "Collections" })).toBeNull();
    expect(collection()).toBeVisible();
    expect(collection().closest(".album-grid")).toBe(
      canvas.getByRole("link", { name: /^Album favori/ }).closest(".album-grid"),
    );
    const kind = canvas.getByText("Collection", { exact: true });
    expect(kind).toBeVisible();
    const title = canvas.getByText("Musique du dimanche", { exact: true });
    expect(kind.getBoundingClientRect().top).toBeGreaterThan(title.getBoundingClientRect().bottom);
    expect(kind.getBoundingClientRect().left).toBeCloseTo(title.getBoundingClientRect().left);
    const expectSameCoverSize = () => {
      const album = canvas
        .getByRole("img", { name: "Pochette de l’album favori" })
        .getBoundingClientRect();
      const mosaic = collection().getBoundingClientRect();
      expect(album.width).toBeGreaterThan(0);
      expect(mosaic.width).toBeCloseTo(album.width, 1);
      expect(mosaic.height).toBeCloseTo(album.height, 1);
      if (canvasElement.querySelector(".density-compact"))
        expect(mosaic.left).toBeCloseTo(album.left, 1);
    };
    const actions = () => {
      const cover = within(collection().parentElement!);
      return {
        play: cover.getByRole("button", { name: "Lire Musique du dimanche" }),
        append: cover.getByRole("button", { name: "Ajouter Musique du dimanche à la suite" }),
        later: cover.getByRole("button", {
          name: /Musique du dimanche (à|de) À écouter plus tard/,
        }),
        heart: cover.getByRole("button", { name: "Retirer Musique du dimanche des favoris" }),
      };
    };
    const expectCorners = () => {
      const box = collection().getBoundingClientRect();
      const [play, append, later, heart] = Object.values(actions()).map((button) =>
        button.getBoundingClientRect(),
      );
      for (const [frame, x, y] of [
        [play!, box.right - play!.right, play!.top - box.top],
        [append!, box.right - append!.right, box.bottom - append!.bottom],
        [later!, later!.left - box.left, later!.top - box.top],
        [heart!, heart!.left - box.left, box.bottom - heart!.bottom],
      ] as const) {
        expect(x).toBeCloseTo(8, 0);
        expect(y).toBeCloseTo(8, 0);
        expect(frame.width).toBeCloseTo(play!.width, 0);
      }
      expect(later!.right).toBeLessThan(play!.left);
      expect(later!.bottom).toBeLessThan(heart!.top);
    };
    const compactButton = canvas.getByRole("button", { name: "Liste compacte" });
    const header = canvasElement.querySelector(".page-sticky-header")!;
    const headerFrame = header.getBoundingClientRect();
    const headerNodes = [...header.querySelectorAll("button, input")];
    const headerFrames = headerNodes.map((node) => node.getBoundingClientRect());
    const expectSameHeader = () => {
      const frame = header.getBoundingClientRect();
      expect(frame.width).toBeCloseTo(headerFrame.width, 0);
      expect(frame.height).toBeCloseTo(headerFrame.height, 0);
      expect([...header.querySelectorAll("button, input")]).toEqual(headerNodes);
      for (const [n, node] of headerNodes.entries()) {
        expect(node.getBoundingClientRect().left).toBeCloseTo(headerFrames[n]!.left, 0);
        expect(node.getBoundingClientRect().top).toBeCloseTo(headerFrames[n]!.top, 0);
      }
    };
    expectSameCoverSize();
    expectCorners();
    await userEvent.click(compactButton);
    expectSameHeader();
    expectSameCoverSize();
    expectCorners();
    await userEvent.click(compactButton);
    expectSameHeader();
    const albumHeart = canvas.getByRole("button", { name: "Retirer Album favori des favoris" });
    expect(getComputedStyle(actions().heart).borderRadius).toBe(
      getComputedStyle(albumHeart).borderRadius,
    );
    expect(actions().heart.getBoundingClientRect().width).toBeCloseTo(
      albumHeart.getBoundingClientRect().width,
      1,
    );
    await choose("Collections");
    expect(canvas.queryByRole("link", { name: /^Album favori/ })).toBeNull();
    if (matchMedia("(hover: hover)").matches) {
      expect(getComputedStyle(actions().play).opacity).toBe("0");
      actions().play.focus();
    }
    expect(getComputedStyle(actions().play).opacity).toBe("1");
    for (const button of Object.values(actions())) {
      const box = button.getBoundingClientRect();
      expect(button).toBe(
        document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest("button"),
      );
    }
    await userEvent.click(actions().play);
    expect(canvas.getByLabelText("Commande de lecture")).toHaveTextContent("play-sunday");
    await userEvent.click(actions().append);
    expect(canvas.getByLabelText("Commande de lecture")).toHaveTextContent("append-sunday");
    await userEvent.click(actions().later);
    expect(actions().later).toHaveAttribute("aria-pressed", "true");
    expect(canvas.getByLabelText("Collection ouverte")).toBeEmptyDOMElement();
    await userEvent.click(collection());
    expect(canvas.getByLabelText("Collection ouverte")).toHaveTextContent("sunday");
    const heart = canvas.getByRole("button", { name: "Retirer Musique du dimanche des favoris" });
    heart.focus();
    await userEvent.keyboard("{Enter}");
    expect(canvas.getByText("Aucune collection favorite dans cette sélection.")).toBeVisible();
    await choose("Tout");
    expect(canvas.getByRole("link", { name: /^Album favori/ })).toBeVisible();
    expect(canvas.queryByRole("heading", { name: "Collections" })).toBeNull();
    canvasElement.dataset.favouriteCollectionFilterChecked = "passed";
  },
};

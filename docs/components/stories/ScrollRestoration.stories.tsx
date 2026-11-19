import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For, onCleanup, Show } from "solid-js";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { AlphabetRail } from "../../../src/components/AlphabetRail";
import { CoverFlowView } from "../../../src/components/CoverFlowView";
import { createCoverPosition } from "../../../src/visualizer/cover-position";
import type { Album } from "../../../src/library/types";
import { PageLoader } from "../../../src/components/PageLoader";
import { createCardLayoutRetention } from "../../../src/navigation/catalog-presentation";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { scrollToAlbum } from "../../../src/library/alphabet";
import { browserNavigationHost, createNavigation } from "../../../src/navigation/history";

function ReturningCatalogue() {
  const browser = browserNavigationHost();
  let current = { hash: "#/composers", state: undefined as unknown };
  const navigation = createNavigation(
    {
      ...browser,
      current: () => current,
      push: (hash, state) => (current = { hash, state }),
      replace: (state) => (current = { ...current, state }),
      listen: () => () => {},
    },
    () => "Catalogue",
  );
  const [lastBatch, setLastBatch] = createSignal(true);
  function Catalogue() {
    let results!: HTMLDivElement;
    let selected: string | undefined;
    const rowFor = (reference: string) =>
      results.querySelector<HTMLElement>('[data-album-reference="' + reference + '"]');
    onCleanup(
      navigation.bindCatalogueViewport({
        capture: () => ({
          key: "composers",
          offset: 0,
          ...(selected && { letter: "V", reference: selected }),
        }),
        align: (position) => {
          const row = position.reference && rowFor(position.reference);
          if (!row) return false;
          selected = position.reference;
          scrollToAlbum(row);
          return true;
        },
      }),
    );
    const rows = () => (lastBatch() ? ["A", "N", "V"] : ["A"]);
    return (
      <section class="page album-alphabet-layout">
        <AlphabetRail
          available={rows()}
          rowSelector="[data-album-reference]"
          content={() => results}
          onSelect={(letter) => {
            const row = rowFor(letter + "0");
            if (!row) return false;
            selected = row.dataset.albumReference;
            scrollToAlbum(row);
            return true;
          }}
        />
        <div
          ref={(element) => {
            results = element;
          }}
          class="library-results"
        >
          <div class="album-grid" style={{ "grid-template-columns": "repeat(3, minmax(0, 1fr))" }}>
            <For each={rows()}>
              {(letter) => (
                <For each={Array.from({ length: 12 }, (_, i) => letter + i)}>
                  {(reference) => (
                    <article
                      class="album-card"
                      data-initial={letter}
                      data-album-reference={reference}
                    >
                      <div class="artwork" style={{ "aspect-ratio": "1", background: "#25473d" }} />
                      <strong>{reference}</strong>
                    </article>
                  )}
                </For>
              )}
            </For>
          </div>
        </div>
      </section>
    );
  }
  return (
    <>
      <button onClick={() => navigation.navigate("#/compilations")}>Compilations</button>
      <button
        onClick={() => {
          setLastBatch(false);
          navigation.navigate("#/composers");
        }}
      >
        Compositeurs
      </button>
      <button onClick={() => setLastBatch(true)}>Publier le dernier lot</button>
      <main
        id="content"
        style={{ height: "630px", overflow: "auto", "max-width": "900px" }}
        data-restoring-scroll={browser.restoring() ? "" : undefined}
      >
        <Show when={browser.restoring()}>
          <div class="scroll-restore-loader">
            <PageLoader />
          </div>
        </Show>
        <header class="catalog-header sticky-header" style={{ height: "60px" }}>
          Catalogue
        </header>
        <Show when={navigation.section() === "composers"} fallback={<p>Compilations</p>}>
          <Catalogue />
        </Show>
      </main>
    </>
  );
}

const meta = { title: "Library/ScrollRestoration", component: ReturningCatalogue } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const AlbumsAndComposerIndex: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const main = canvasElement.querySelector("main")!;
    const card = (reference: string) =>
      main.querySelector<HTMLElement>('[data-album-reference="' + reference + '"]')!;
    const v = () => canvas.getByRole("button", { name: "Aller à la lettre V" });
    const leave = () => userEvent.click(canvas.getByRole("button", { name: "Compilations" }));
    const returnToCatalogue = () =>
      userEvent.click(canvas.getByRole("button", { name: "Compositeurs" }));
    const publish = () =>
      userEvent.click(canvas.getByRole("button", { name: "Publier le dernier lot" }));
    const waitForLoading = async () => {
      await waitFor(() => expect(canvas.getByRole("status")).toBeVisible());
      expect(card("A0")).not.toBeVisible();
      expect(main.getAttribute("data-restoring-scroll")).not.toBeNull();
      expect(card("V0")).toBeNull();
    };
    await waitFor(() => expect(v()).toBeVisible());
    const wanted = card("N6").offsetTop;
    main.scrollTo({ top: wanted, behavior: "instant" });
    await leave();
    await returnToCatalogue();
    await waitForLoading();
    await publish();
    await waitFor(() => expect(canvas.queryByRole("status")).toBeNull());
    expect(main.scrollTop).toBe(wanted);
    expect(card("N6")).toBeVisible();
    await userEvent.click(v());
    await waitFor(() => expect(v()).toHaveAttribute("aria-current", "true"));
    await leave();
    await returnToCatalogue();
    await waitForLoading();
    await publish();
    await waitFor(() => expect(v()).toHaveAttribute("aria-current", "true"));
    expect(card("V0").getBoundingClientRect().top).toBeCloseTo(
      main.querySelector("header")!.getBoundingClientRect().bottom + 8,
      0,
    );
    expect(canvas.queryByRole("status")).toBeNull();
    canvasElement.dataset.scrollRestorationChecked = "passed";
  },
};

export const SavedCoverFlow: Story = {
  render: () => {
    const [complete, setComplete] = createSignal(false);
    const position = createCoverPosition();
    position.select("release:nacres", false);
    const albums: Album[] = [
      {
        title: "Aurores",
        reference: "release:aurores",
        artist: null,
        year: 2001,
        compilation: false,
        tags: [],
      },
      {
        title: "Nacres",
        reference: "release:nacres",
        artist: null,
        year: 2002,
        compilation: false,
        tags: [],
      },
    ];
    return (
      <main id="content" style={{ height: "620px" }}>
        <button onClick={() => setComplete(true)}>Publier le dernier lot</button>
        <CoverFlowView
          albums={complete() ? albums : albums.slice(0, 1)}
          position={position}
          reverse={false}
          complete={complete()}
          artwork={() => (
            <div class="artwork" style={{ "aspect-ratio": 1, background: "#25473d" }} />
          )}
          source={() => null}
          actions={() => null}
        />
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("status")).toBeVisible();
    expect(canvas.queryByRole("region", { name: "Cover Flow" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Publier le dernier lot" }));
    await waitFor(() => {
      expect(canvas.getByRole("region", { name: "Cover Flow" })).toBeVisible();
      expect(
        canvasElement.querySelector(".cover-flow-alphabet [aria-current=true]"),
      ).toHaveTextContent("N");
    });
    expect(canvas.queryByRole("status")).toBeNull();
    canvasElement.dataset.coverFlowRestorationChecked = "passed";
  },
};

export const CoverFlowControlsFit: Story = {
  render: (_, { parameters }) => {
    const albums: Album[] = [
      {
        title: "Nacres",
        reference: "release:nacres",
        artist: null,
        year: 2002,
        compilation: false,
        tags: [],
      },
      {
        title: "Violette",
        reference: "release:violette",
        artist: null,
        year: 2004,
        compilation: false,
        tags: [],
      },
    ];
    return (
      <div
        class="app sidebar-hidden"
        style={{
          height: parameters.short ? "560px" : "690px",
          width: parameters.short ? "360px" : "560px",
          "max-width": "100%",
        }}
      >
        <div class="topbar">Phémios</div>
        <main id="content">
          <header class="catalog-header sticky-header" style={{ height: "190px" }}>
            Compositeurs
          </header>
          <section class="page library-page">
            <div>
              <div class="library-results">
                <CoverFlowView
                  albums={albums}
                  position={createCoverPosition()}
                  reverse={false}
                  caption={() => "Compositeur · Camille Laurent"}
                  artwork={() => (
                    <div class="artwork" style={{ "aspect-ratio": 1, background: "#25473d" }} />
                  )}
                  source={() => null}
                  actions={() => null}
                />
              </div>
            </div>
          </section>
        </main>
        <footer class="player-bar">Lecture</footer>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const main = canvasElement.querySelector("main")!;
    const footer = canvasElement.querySelector("footer")!;
    const alphabet = main.querySelector(".cover-flow-alphabet")!;
    const slider = within(main).getByRole("slider");
    const stage = main.querySelector(".cover-flow-stage")!;
    const cover = main.querySelector(".cover-flow-card.central")!;
    const first = alphabet.querySelector("button")!;
    const last = alphabet.querySelector("button:last-child")!;
    expect(first).toHaveTextContent("#");
    expect(last).toHaveTextContent("Z");
    expect(last.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      footer.getBoundingClientRect().top,
    );
    expect(slider.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      footer.getBoundingClientRect().top,
    );
    expect(cover.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      stage.getBoundingClientRect().top,
    );
    expect(cover.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      stage.getBoundingClientRect().bottom,
    );
    expect(main.scrollHeight).toBeLessThanOrEqual(main.clientHeight + 1);
    const letter = within(main).getByRole("button", { name: "V · Violette" });
    await userEvent.click(letter);
    expect(letter).toHaveAttribute("aria-current", "true");
    canvasElement.dataset.coverFlowControlsChecked = "passed";
  },
};

export const CoverFlowControlsShort: Story = {
  ...CoverFlowControlsFit,
  parameters: { short: true },
};

export const CoverFlowAlignedAlphabet: Story = {
  render: () => (
    <main style={{ height: "570px" }}>
      <CoverFlowView
        albums={["Aurore", "Aube", "Altitude", "Nacres", "Zéphyr"].map((title, index) => ({
          title,
          reference: "release:example" + index,
          artist: null,
          year: 2000,
          compilation: false,
          tags: [],
        }))}
        position={createCoverPosition()}
        reverse={false}
        alphabetInitial={(reference) => (reference.endsWith("4") ? "V" : undefined)}
        artwork={() => <div class="artwork real-art" />}
        source={() => null}
        actions={() => null}
      />
    </main>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const slider = canvas.getByRole("slider") as HTMLInputElement;
    const range = slider.getBoundingClientRect();
    const alphabet = canvasElement.querySelector(".cover-flow-alphabet")!;
    const inset = parseFloat(getComputedStyle(alphabet).paddingInlineStart);
    const active = () => alphabet.querySelector("[aria-current=true]")!;
    const check = (initial: string) => {
      expect(active()).toHaveTextContent(initial);
      const rect = active().getBoundingClientRect();
      const thumb =
        range.left +
        inset +
        (slider.valueAsNumber / Number(slider.max)) * (range.width - inset * 2);
      expect(thumb).toBeGreaterThanOrEqual(rect.left);
      expect(thumb).toBeLessThanOrEqual(rect.right);
    };
    check("A");
    const initialInk = getComputedStyle(slider).accentColor;
    const background = canvasElement.querySelector("main")!;
    for (const pointerType of ["mouse", "touch"]) {
      const pointer = { pointerId: 13, button: 0, isPrimary: true, pointerType };
      fireEvent.pointerDown(slider, pointer);
      const activeInk = getComputedStyle(slider).accentColor;
      expect(activeInk).not.toBe(initialInk);
      fireEvent.pointerLeave(slider, pointer);
      fireEvent.change(slider);
      fireEvent.pointerUp(background, { ...pointer, pointerId: 14 });
      expect(getComputedStyle(slider).accentColor).toBe(activeInk);
      if (pointerType === "mouse") fireEvent.pointerUp(background, pointer);
      else fireEvent.pointerCancel(background, pointer);
      expect(getComputedStyle(slider).accentColor).toBe(initialInk);
    }
    await userEvent.click(canvas.getByRole("button", { name: "V · Zéphyr" }));
    check("V");
    fireEvent.input(slider, {
      target: { value: String(Math.round((Number(slider.max) * 14.5) / 27)) },
    });
    fireEvent.change(slider);
    await waitFor(() => check("N"));
    expect(canvasElement.querySelector(".cover-flow-caption")).toHaveTextContent("Nacres");
    const green = getComputedStyle(active()).color;
    for (const letter of alphabet.querySelectorAll("button")) {
      if (letter !== active()) expect(getComputedStyle(letter).color).not.toBe(green);
    }
    slider.focus();
    await userEvent.keyboard("{ArrowLeft}");
    check("A");
    await userEvent.keyboard("{ArrowUp}");
    check("N");
    expect(slider).toHaveFocus();
    canvasElement.dataset.coverAlphabetChecked = "passed";
  },
};

export const PersonalCardsKeepTheirPlace: Story = {
  render: () => {
    let page!: HTMLElement;
    const [compact, setCompact] = createSignal(false);
    const change = createCardLayoutRetention(() => page, "[data-card-reference]");
    const cards = () => (
      <div class="album-grid">
        <For each={Array.from({ length: 24 }, (_, n) => n + 1)}>
          {(n) => (
            <article class="album-card" data-card-reference={n}>
              <div class="artwork real-art" />
              <a class="album-title-link" href="#">
                Carte {n}
              </a>
            </article>
          )}
        </For>
      </div>
    );
    return (
      <main style={{ height: "500px", width: "590px", "max-width": "100%", overflow: "auto" }}>
        <section
          ref={(element) => {
            page = element;
          }}
          class="page"
          classList={{ "density-compact": compact() }}
        >
          <StickyHeader>
            <button type="button" onClick={() => change(() => setCompact(!compact()))}>
              Changer l’affichage
            </button>
          </StickyHeader>
          <Show when={compact()} fallback={cards()}>
            {cards()}
          </Show>
        </section>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const main = canvasElement.querySelector("main")!;
    const button = within(main).getByRole("button", { name: "Changer l’affichage" });
    const row = () => main.querySelector<HTMLElement>('[data-card-reference="13"]')!;
    await userEvent.click(button);
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(main.scrollTop).toBe(0);
    const before = row();
    scrollToAlbum(before, -12);
    const top = before.getBoundingClientRect().top;
    expect(main.scrollTop).toBeGreaterThan(0);
    await userEvent.click(button);
    await waitFor(() => {
      expect(row()).not.toBe(before);
      expect(row().getBoundingClientRect().top).toBeCloseTo(top, 0);
    });
    canvasElement.dataset.personalCardPositionChecked = "passed";
  },
};

export const CoverFlowYears: Story = {
  render: () => {
    const [reverse, setReverse] = createSignal(false);
    const rows = [1991, 1991, 2003, 2025].map((year, index) => ({
      title: "Album " + index,
      year,
      artist: null,
      reference: "release:year" + index,
      tags: [],
      compilation: false,
    }));
    const position = createCoverPosition();
    return (
      <main style={{ height: "570px" }}>
        <button onClick={() => setReverse(!reverse())}>Inverser</button>
        <CoverFlowView
          years
          showAlphabet={false}
          albums={reverse() ? [...rows].reverse() : rows}
          position={position}
          reverse={reverse()}
          artwork={() => <div class="artwork real-art" />}
          source={() => null}
          actions={() => null}
        />
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dates = within(canvas.getByRole("group", { name: "Année" }));
    const labels = () => dates.getAllByRole("button").map((b) => b.textContent);
    expect(labels()).toEqual(["1991", "2003", "2025"]);
    await userEvent.click(dates.getByRole("button", { name: "2003" }));
    await waitFor(() =>
      expect(canvas.getByRole("slider")).toHaveAttribute("aria-valuetext", "2003 · Album 2 · 3/4"),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Inverser" }));
    expect(labels()).toEqual(["2025", "2003", "1991"]);
    canvasElement.dataset.coverYears = "passed";
  },
};

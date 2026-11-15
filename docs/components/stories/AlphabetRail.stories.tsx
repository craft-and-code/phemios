import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For } from "solid-js";
import { expect, userEvent, within, waitFor, fireEvent } from "storybook/test";
import { scrollToAlbum } from "../../../src/library/alphabet";
import { ArtistCard } from "../../../src/components/ArtistCard";
import { AlphabetRail } from "../../../src/components/AlphabetRail";
const meta = {
  title: "Library/AlbumAlphabet",
  component: AlphabetRail,
  args: { available: ["A", "B", "E", "Z"], onSelect: () => {} },
} satisfies Meta<typeof AlphabetRail>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Albums: Story = {
  render: (args, context) => {
    const [selected, setSelected] = createSignal("");
    let content: HTMLDivElement | undefined;
    return (
      <div data-alphabet-viewport style={{ height: "620px", overflow: "auto", width: "100%" }}>
        <header class="catalog-header sticky-header" style={{ height: "90px" }}>
          Album catalogue
        </header>
        <div class="page album-alphabet-layout">
          <AlphabetRail
            {...args}
            content={() => content}
            onSelect={(letter) => {
              setSelected(letter);
              const target = content?.querySelector<HTMLElement>(`[data-initial="${letter}"]`);
              if (target) scrollToAlbum(target);
            }}
          />
          <div
            ref={(element) => {
              content = element;
            }}
            class="library-results"
          >
            <output aria-label="Selected initial">{selected()}</output>
            <div class="album-grid">
              <For
                each={(() => {
                  const rows = Array.from(
                    { length: 40 },
                    (_, i) => ["Alpha", "Bêta", "Équinoxe", "Zénith"][Math.floor(i / 10)]!,
                  );
                  return args.reverse || context.parameters.reverseResults ? rows.reverse() : rows;
                })()}
              >
                {(title) => (
                  <article class="album-card" data-initial={title.startsWith("É") ? "E" : title[0]}>
                    <div
                      class="artwork"
                      style={{
                        "aspect-ratio": "1",
                        background: "linear-gradient(135deg,#234946,#717449)",
                      }}
                    />
                    <strong>{title}</strong>
                  </article>
                )}
              </For>
            </div>
          </div>
        </div>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(c.getByRole("button", { name: "Aller à la lettre B" })).toBeVisible(),
    );
    await userEvent.click(c.getByRole("button", { name: "Aller à la lettre B" }));
    expect(c.getByLabelText("Selected initial")).toHaveTextContent("B");
    const target = canvasElement.querySelector('[data-initial="B"]')!.getBoundingClientRect();
    const fixedHeader = canvasElement.querySelector(".catalog-header")!.getBoundingClientRect();
    expect(target.top - fixedHeader.bottom).toBeCloseTo(8, 0);
    expect(canvasElement.querySelector(".alphabet-preview")!.getBoundingClientRect().height).toBe(
      52,
    );

    const viewport = canvasElement.querySelector<HTMLElement>("[data-alphabet-viewport]")!;
    const railNode = canvasElement.querySelector("nav")!;
    const rail = railNode.getBoundingClientRect();
    const grid = canvasElement.querySelector(".album-grid")!.getBoundingClientRect();
    expect(rail.right).toBeLessThanOrEqual(grid.left);
    const header = viewport.querySelector(".catalog-header")!.getBoundingClientRect();
    expect(rail.top).toBeGreaterThanOrEqual(header.bottom + 8);
    expect(Math.abs(rail.bottom - (viewport.getBoundingClientRect().bottom - 4))).toBeLessThan(2);
    const left = grid.left;
    const initial = (letter: string) =>
      c.getByRole("button", { name: `Aller à la lettre ${letter}` });
    await waitFor(() => expect(initial("B")).toHaveAttribute("aria-current", "true"));
    viewport.scrollTop = 0;
    const first = canvasElement.querySelector<HTMLElement>(".album-card")!.dataset.initial!;
    await waitFor(() => expect(initial(first)).toHaveAttribute("aria-current", "true"));
    expect(canvasElement.querySelectorAll('nav button[aria-current="true"]')).toHaveLength(1);
    viewport.scrollTop = viewport.scrollHeight;
    const last =
      canvasElement.querySelector<HTMLElement>(".album-card:last-child")!.dataset.initial!;
    await waitFor(() => expect(initial(last)).toHaveAttribute("aria-current", "true"));
    expect(getComputedStyle(initial(last)).color).not.toBe(getComputedStyle(initial(first)).color);
    expect(getComputedStyle(initial(last)).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    viewport.scrollTop = 400;
    await new Promise(requestAnimationFrame);
    expect(railNode.getBoundingClientRect().top).toBe(rail.top);
    expect(canvasElement.querySelector(".album-grid")!.getBoundingClientRect().left).toBe(left);
    viewport.style.height = "320px";
    await waitFor(() => expect(railNode.getBoundingClientRect().height).toBe(0));
    viewport.style.height = "620px";
    await waitFor(() => expect(railNode.getBoundingClientRect().height).toBeGreaterThan(400));
    expect(canvasElement.querySelector(".album-alphabet-layout")!.scrollWidth).toBeLessThanOrEqual(
      canvasElement.clientWidth,
    );
    await userEvent.click(c.getByRole("button", { name: "Aller à la lettre A" }));
    expect(c.getByLabelText("Selected initial")).toHaveTextContent("A");
    canvasElement.dataset.alphabetChecked = "passed";
  },
};

export const CompactList: Story = {
  ...Albums,
  decorators: [
    (Story) => (
      <div class="density-compact">
        <Story />
      </div>
    ),
  ],
};

export const Reverse: Story = {
  ...Albums,
  args: { reverse: true },
  play: async (context) => {
    await Albums.play!(context);
    const root = context.canvasElement,
      c = within(root);
    const letters = [...root.querySelectorAll("nav button")].map((node) => node.textContent);
    expect(letters).toEqual([..."ZYXWVUTSRQPONMLKJIHGFEDCBA", "#"]);
    const nav = root.querySelector("nav")!;
    const e = c.getByRole("button", { name: "Aller à la lettre E" }).getBoundingClientRect();
    fireEvent.pointerDown(nav, { pointerId: 1, button: 0 });
    fireEvent.pointerMove(nav, {
      pointerId: 1,
      clientX: e.x + e.width / 2,
      clientY: e.y + e.height / 2,
    });
    fireEvent.pointerUp(nav, { pointerId: 1 });
    expect(c.getByLabelText("Selected initial")).toHaveTextContent("E");
    root.dataset.reverseChecked = "passed";
  },
};

export const Artists: Story = {
  args: { label: "Index alphabétique des artistes", reverse: true },
  render: (args) => {
    const [selected, setSelected] = createSignal("");
    let content: HTMLDivElement | undefined;
    const rows = ["Zénith", "Équinoxe", "Bêta", "Alpha"];
    return (
      <main
        data-alphabet-viewport
        style={{ height: "700px", overflow: "hidden", display: "flex", "flex-direction": "column" }}
      >
        <header class="catalog-header sticky-header" style={{ height: "60px", "flex-shrink": 0 }}>
          Artist catalogue
        </header>
        <section class="page library-page artist-featured-library">
          <div>
            <AlphabetRail
              {...args}
              content={() => content}
              onSelect={(letter) => {
                setSelected(letter);
                const target = content?.querySelector<HTMLElement>(`[data-initial="${letter}"]`);
                if (target) scrollToAlbum(target);
              }}
            />
            <div
              class="library-results"
              data-navigation-scroll
              ref={(node) => {
                content = node;
              }}
            >
              <ul class="artist-presentations artist-presentations-discography">
                <For each={rows}>
                  {(name) => (
                    <li data-initial={name.startsWith("É") ? "E" : name[0]}>
                      <ArtistCard
                        view="discography"
                        name={name}
                        href="#/artists"
                        metadata="Fictional artist"
                        albumCount={1}
                        fallback={<span>{name}</span>}
                        play={<span />}
                      />
                    </li>
                  )}
                </For>
              </ul>
            </div>
            <output aria-label="Selected artist initial">{selected()}</output>
          </div>
        </section>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    await document.fonts.ready;
    const c = within(canvasElement);
    await waitFor(() =>
      expect(c.getByRole("button", { name: "Aller à la lettre A" })).toBeVisible(),
    );
    await userEvent.click(c.getByRole("button", { name: "Aller à la lettre A" }));
    const shell = canvasElement.querySelector<HTMLElement>("main")!,
      pane = canvasElement.querySelector<HTMLElement>("[data-navigation-scroll]")!;
    await waitFor(() => expect(pane.scrollTop).toBeGreaterThan(0));
    expect(shell.scrollTop).toBe(0);
    const target = canvasElement.querySelector('[data-initial="A"]')!.getBoundingClientRect();
    expect(target.top).toBeGreaterThanOrEqual(pane.getBoundingClientRect().top - 1);
    const rail = canvasElement.querySelector("nav")!.getBoundingClientRect();
    expect(rail.right).toBeLessThanOrEqual(pane.getBoundingClientRect().left);
    await waitFor(() =>
      expect(
        canvasElement.querySelector("nav")!.getBoundingClientRect().bottom,
      ).toBeLessThanOrEqual(pane.getBoundingClientRect().bottom),
    );
    expect(c.getByLabelText("Selected artist initial")).toHaveTextContent("A");
    canvasElement.dataset.artistAlphabetChecked = "passed";
  },
};

export const NarrowArtists: Story = {
  ...Artists,
  decorators: [
    (Story) => (
      <div style={{ width: "420px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const FixedAlphabetWithReverseResults: Story = {
  ...Albums,
  parameters: { reverseResults: true },
  play: async (context) => {
    await Albums.play!(context);
    const root = context.canvasElement;
    expect([...root.querySelectorAll("nav button")].map((node) => node.textContent)).toEqual([
      "#",
      ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ",
    ]);
    expect(root.querySelector(".album-card strong")).toHaveTextContent("Zénith");
    root.dataset.fixedAlphabetChecked = "passed";
  },
};

export const PagedJump: Story = {
  render: () => {
    const [landing, setLanding] = createSignal<{ reference: string; letter: string }>();
    let content: HTMLDivElement | undefined;
    return (
      <div data-alphabet-viewport style={{ height: "620px", overflow: "auto", width: "100%" }}>
        <header class="catalog-header sticky-header" style={{ height: "90px" }}>
          Album catalogue
        </header>
        <div class="page album-alphabet-layout">
          <AlphabetRail
            available={["A", "Z"]}
            content={() => content}
            onSelect={(letter) => {
              requestAnimationFrame(() => setLanding({ reference: letter, letter }));
              return false;
            }}
            landing={landing}
            landingNode={(reference) =>
              content?.querySelector<HTMLElement>(`[data-initial="${reference}"]`) ?? undefined
            }
          />
          <div
            ref={(element) => {
              content = element;
            }}
            class="library-results"
          >
            <For each={Array.from({ length: 18 }, (_, row) => row)}>
              {(row) => (
                <p
                  data-initial={row < 2 ? "A" : (landing()?.letter ?? "A")}
                  style={{ height: "56px" }}
                >
                  {row < 2 || landing()?.letter !== "Z" ? `Alpha ${row}` : `Zénith ${row}`}
                </p>
              )}
            </For>
          </div>
        </div>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const letter = await canvas.findByRole("button", { name: "Aller à la lettre Z" });
    await waitFor(() => expect(letter).toBeVisible());
    expect(canvas.queryByText("Zénith 2")).toBeNull();
    letter.focus();
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(letter).toHaveAttribute("aria-current", "true"));
    expect(letter).toHaveFocus();
    const row = canvas.getByText("Zénith 2").getBoundingClientRect();
    const headerBottom = canvasElement
      .querySelector(".catalog-header")!
      .getBoundingClientRect().bottom;
    expect(row.top - headerBottom).toBeCloseTo(8, 0);
    expect(getComputedStyle(letter).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    canvasElement.dataset.pagedAlphabetChecked = "passed";
  },
};

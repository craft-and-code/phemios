import { ArtistCard } from "../../../src/components/ArtistCard";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
const meta = {
  title: "Controls/ListenLater",
  component: ListenLaterButtonView,
  args: { title: "Horizons", selected: false, onToggle: async () => {} },
  render: (args) => {
    const [selected, setSelected] = createSignal(args.selected),
      [navigations, setNavigations] = createSignal(0),
      [plays, setPlays] = createSignal(0);
    return (
      <>
        <div
          style={{ position: "relative", width: "240px", height: "240px", background: "#3d4949" }}
          onClick={() => setNavigations(navigations() + 1)}
        >
          <ListenLaterButtonView
            {...args}
            selected={selected()}
            onToggle={async () => {
              setSelected(selected() !== true);
            }}
          />
          <CoverPlayView
            reference="release:fixture"
            title="Horizons"
            onPlay={async () => {
              setPlays(plays() + 1);
            }}
          />
        </div>
        <output aria-label="Navigation requests">{navigations()}</output>
        <output aria-label="Play requests">{plays()}</output>
      </>
    );
  },
} satisfies Meta<typeof ListenLaterButtonView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const IndependentBookmark: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      button = canvas.getByRole("button", { name: "Ajouter Horizons à À écouter plus tard" });
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(canvas.getByLabelText("Navigation requests")).toHaveTextContent("0");
    expect(canvas.getByLabelText("Play requests")).toHaveTextContent("0");
    button.focus();
    await userEvent.keyboard("{Enter}");
    expect(button).toHaveAttribute("aria-pressed", "false");
    canvasElement.dataset.listenLaterChecked = "passed";
  },
};
export const PartialArtist: Story = { args: { selected: "mixed" } };
export const ReadOnly: Story = { args: { disabled: true } };

export const ArtistPlacement: Story = {
  render: (args) => (
    <div style={{ width: "min(400px, 100%)", height: "600px" }}>
      <ArtistCard
        view="discography"
        name="Horizons"
        href="#fixture"
        metadata="Rock"
        fallback={<span>Artwork</span>}
        albumCount={4}
        logo={`data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80"><rect width="300" height="80" fill="white"/></svg>')}`}
        bookmark={<ListenLaterButtonView {...args} />}
        play={<CoverPlayView reference="artist:fixture" title="Horizons" onPlay={async () => {}} />}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const bookmark = canvasElement.querySelector(".cover-listen-later")!.getBoundingClientRect(),
      play = canvasElement
        .querySelector(".cover-play:not(.cover-listen-later)")!
        .getBoundingClientRect(),
      card = canvasElement.querySelector(".artist-presentation")!.getBoundingClientRect();
    expect(Math.abs(bookmark.left - card.left - 9)).toBeLessThan(1);
    expect(bookmark.top + bookmark.height).toBeLessThan(play.top);
    expect(bookmark.right).toBeLessThan(card.right);
    const button = canvasElement.querySelector<HTMLButtonElement>(".cover-listen-later")!;
    button.focus();
    const logo = canvasElement.querySelector(".artist-presentation-logo")!.getBoundingClientRect();
    const hit = document.elementFromPoint(
      Math.max(bookmark.left, logo.left) + 2,
      Math.max(bookmark.top, logo.top) + 2,
    );
    expect(hit?.closest("button")).toBe(button);
    const accent = getComputedStyle(canvasElement).getPropertyValue("--accent").trim();
    const expected = document.createElement("span");
    expected.style.color = accent;
    canvasElement.append(expected);
    const playButton = canvasElement.querySelector<HTMLButtonElement>("[data-play-reference]")!;
    for (const control of [button, playButton]) {
      control.focus();
      await userEvent.hover(control);
      await new Promise<void>((resolve) => setTimeout(resolve, 200));
      expect(getComputedStyle(control).backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(getComputedStyle(control).borderTopColor).toBe(getComputedStyle(expected).color);
      expect(getComputedStyle(control).color).toBe(getComputedStyle(expected).color);
      expect(getComputedStyle(control.querySelector("svg")!).color).toBe(
        getComputedStyle(control).color,
      );
      expect(getComputedStyle(control).color).not.toBe(getComputedStyle(control).backgroundColor);
      await userEvent.unhover(control);
    }
    expected.remove();
    canvasElement.dataset.listenLaterChecked = "passed";
  },
};

export const SelectedArtistPlacement: Story = { ...ArtistPlacement, args: { selected: true } };

export const EditorialPortrait: Story = {
  render: (args) => {
    const [selected, setSelected] = createSignal(false),
      [navigation, setNavigation] = createSignal(0);
    return (
      <>
        <div
          class="artist-presentations artist-presentations-editorial"
          onClick={() => setNavigation(navigation() + 1)}
        >
          <ArtistCard
            view="editorial"
            name="Horizons"
            href="#fixture"
            metadata="Rock"
            albumCount={4}
            fallback={<div class="artist-presentation-fallback">Artist</div>}
            bookmark={
              <ListenLaterButtonView
                {...args}
                selected={selected()}
                onToggle={async () => {
                  setSelected(!selected());
                }}
              />
            }
            play={
              <CoverPlayView reference="artist:fixture" title="Horizons" onPlay={async () => {}} />
            }
          />
        </div>
        <output aria-label="Navigation">{navigation()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      button = canvas.getByRole("button", { name: "Ajouter Horizons à À écouter plus tard" });
    button.focus();
    const picture = canvasElement
        .querySelector(".artist-presentation-picture")!
        .getBoundingClientRect(),
      box = button.getBoundingClientRect();
    expect(box.left).toBeGreaterThan(picture.left);
    expect(box.right).toBeLessThan(picture.right);
    expect(box.top).toBeGreaterThan(picture.top);
    expect(box.bottom).toBeLessThan(picture.bottom);
    expect(
      document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2)?.closest("button"),
    ).toBe(button);
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(canvas.getByLabelText("Navigation")).toHaveTextContent("0");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.listenLaterChecked = "passed";
  },
};

export const HeaderToggle: Story = {
  render: (args) => {
    const [selected, setSelected] = createSignal(false);
    return (
      <div class="album-eyebrow-row">
        <p class="eyebrow">ALBUM</p>
        <ListenLaterButtonView
          {...args}
          placement="header"
          selected={selected()}
          onToggle={async () => {
            setSelected(!selected());
          }}
        />
        <button type="button">Leave action</button>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const button = canvas.getByRole("button", { name: "Ajouter Horizons à À écouter plus tard" });
    const resting = getComputedStyle(button).backgroundColor;
    const frame = button.getBoundingClientRect();
    const swatch = document.createElement("span");
    swatch.style.color = "var(--accent)";
    canvasElement.append(swatch);
    const accent = getComputedStyle(swatch).color;
    swatch.remove();
    await userEvent.tab();
    button.focus();
    expect(getComputedStyle(button).backgroundColor).toBe(resting);
    expect(getComputedStyle(button).borderTopColor).toBe(accent);
    expect(getComputedStyle(button.querySelector("svg")!).color).toBe(accent);
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "true"));
    await userEvent.click(canvas.getByRole("button", { name: "Leave action" }));
    expect(getComputedStyle(button).backgroundColor).toBe(resting);
    expect(getComputedStyle(button).borderTopColor).toBe(accent);
    expect(getComputedStyle(button.querySelector("svg")!).color).toBe(accent);
    await userEvent.tab();
    button.focus();
    expect(getComputedStyle(button.querySelector(".cover-removal-icon")!).display).toBe("block");
    expect(button.getBoundingClientRect().width).toBe(frame.width);
    expect(button.getBoundingClientRect().height).toBe(frame.height);
    await userEvent.click(button);
    await waitFor(() => expect(button).toHaveAttribute("aria-pressed", "false"));
    await userEvent.click(canvas.getByRole("button", { name: "Leave action" }));
    expect(button.querySelector(".cover-removal-icon")).toBeNull();
    expect(getComputedStyle(button).borderTopColor).not.toBe(accent);
    canvasElement.dataset.headerToggleChecked = "passed";
  },
};

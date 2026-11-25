import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { CoverFavouriteButton } from "../../../src/components/CoverFavouriteButton";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
/** Held acknowledgements expose each real cover action's transient state without a native account. */
function CoverCorners(props: { flow?: boolean; disabled?: boolean; selected?: boolean }) {
  const [selected, setSelected] = createSignal(props.selected === true),
    [favourite, setFavourite] = createSignal(props.selected === true),
    [requests, setRequests] = createSignal(0),
    [navigations, setNavigations] = createSignal(0);
  let complete = () => {};
  function request() {
    setRequests((value) => value + 1);
    return new Promise<void>((resolve) => {
      complete = resolve;
    });
  }
  const artwork = () => (
    <div class="artwork" data-palette="1">
      <span>Horizons</span>
    </div>
  );
  const actions = () => (
    <>
      <ListenLaterButtonView
        title="Horizons"
        selected={selected()}
        disabled={props.disabled}
        onToggle={async () => {
          await request();
          setSelected(!selected());
        }}
      />
      <CoverFavouriteButton
        title="Horizons"
        selected={favourite()}
        disabled={props.disabled}
        onToggle={setFavourite}
      />
      <CoverPlayView
        title="Horizons"
        reference="release:fixture"
        disabled={props.disabled}
        onPlay={request}
      />
      <QueueAppendView
        title="Horizons"
        reference="release:fixture"
        disabled={props.disabled}
        class="cover-play play-action cover-queue-append"
        onAppend={async () => {
          await request();
          return 3;
        }}
      />
    </>
  );
  return (
    <>
      <div
        onClick={() => setNavigations((value) => value + 1)}
        style={{ width: "360px", "max-width": "100%" }}
      >
        <Show
          when={props.flow}
          fallback={
            <AlbumCardView
              href="#fixture"
              title="Horizons"
              year={2026}
              artwork={artwork()}
              actions={actions()}
            />
          }
        >
          <article
            class="cover-flow-card central"
            style={{
              position: "relative",
              left: "auto",
              top: "auto",
              transform: "none",
              "--cover-size": "min(360px, 100vw - 82px)",
            }}
          >
            <a href="#fixture">{artwork()}</a>
            {actions()}
          </article>
        </Show>
      </div>
      <output aria-label="Requests">{requests()}</output>
      <output aria-label="Navigation">{navigations()}</output>
      <button onClick={() => complete()}>Confirm request</button>
    </>
  );
}
const meta = { title: "Controls/CoverCorners", component: CoverCorners } satisfies Meta<
  typeof CoverCorners
>;
export default meta;
type Story = StoryObj<typeof meta>;
const interaction: Story["play"] = async ({ canvasElement }) => {
  const canvas = within(canvasElement),
    play = canvas.getByRole("button", { name: "Lire Horizons" }),
    later = canvas.getByRole("button", { name: "Ajouter Horizons à À écouter plus tard" }),
    add = canvas.getByRole("button", { name: "Ajouter Horizons à la suite" }),
    favourite = canvas.getByRole("button", { name: "Ajouter Horizons aux favoris" });
  const swatch = document.createElement("span");
  swatch.style.color = "var(--accent)";
  canvasElement.append(swatch);
  const accent = getComputedStyle(swatch).color;
  swatch.remove();
  const resting = getComputedStyle(play).backgroundColor;
  function expectAccent(button: HTMLElement) {
    expect(getComputedStyle(button).backgroundColor).toBe(resting);
    expect(getComputedStyle(button).borderTopColor).toBe(accent);
    expect(getComputedStyle(button.querySelector("svg")!).color).toBe(accent);
  }
  for (const control of [later, play, add, favourite]) {
    expect(getComputedStyle(control).borderTopColor).not.toBe(accent);
    expect(getComputedStyle(control.querySelector("svg")!).color).not.toBe(accent);
  }
  const p = play.getBoundingClientRect(),
    l = later.getBoundingClientRect(),
    a = add.getBoundingClientRect(),
    f = favourite.getBoundingClientRect(),
    cover = play.parentElement!.getBoundingClientRect(),
    inset = p.top - cover.top;
  for (const gap of [
    a.left - cover.left,
    a.top - cover.top,
    cover.right - p.right,
    f.left - cover.left,
    cover.bottom - f.bottom,
    cover.right - l.right,
    cover.bottom - l.bottom,
  ])
    expect(gap).toBeCloseTo(inset, 0);
  expect(a.right).toBeLessThan(p.left);
  expect(f.right).toBeLessThan(l.left);
  expect(a.bottom).toBeLessThan(f.top);
  expect(p.bottom).toBeLessThan(l.top);
  for (const bounds of [a, l, f]) {
    expect(bounds.width).toBe(p.width);
    expect(bounds.height).toBe(p.height);
  }
  for (const [index, button] of [later, play, add].entries()) {
    await userEvent.tab();
    button.focus();
    expectAccent(button);
    const before = button.getBoundingClientRect();
    await userEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expectAccent(button);
    expect(getComputedStyle(button).opacity).toBe("1");
    const after = button.getBoundingClientRect();
    expect([after.x, after.y, after.width, after.height]).toEqual([
      before.x,
      before.y,
      before.width,
      before.height,
    ]);
    await userEvent.click(button);
    expect(canvas.getByLabelText("Requests")).toHaveTextContent(String(index + 1));
    expect(canvas.getByLabelText("Navigation")).toHaveTextContent("0");
    await userEvent.click(canvas.getByRole("button", { name: "Confirm request" }));
    await waitFor(() => expect(button).toBeEnabled());
  }
  expect(add.querySelector(".lucide-check")).not.toBeNull();
  expect(later).toHaveAttribute("aria-pressed", "true");
  expectAccent(later);
  const laterRemoval = later.querySelector(".lucide-minus")!;
  expect(getComputedStyle(laterRemoval).display).toBe("none");
  await userEvent.tab();
  later.focus();
  expect(later).toHaveAttribute("title", "Retirer Horizons de À écouter plus tard");
  expect(getComputedStyle(later.querySelector("svg")!).display).toBe("none");
  expect(getComputedStyle(laterRemoval).display).toBe("block");
  later.blur();
  expect(getComputedStyle(laterRemoval).display).toBe("none");
  expect(getComputedStyle(later).opacity).toBe("1");
  expect(getComputedStyle(later).pointerEvents).toBe("auto");
  await userEvent.tab();
  favourite.focus();
  expectAccent(favourite);
  await userEvent.click(favourite);
  await waitFor(() => expect(favourite).toHaveAttribute("aria-pressed", "true"));
  favourite.blur();
  expectAccent(favourite);
  expect(getComputedStyle(favourite).opacity).toBe("1");
  expect(getComputedStyle(favourite).pointerEvents).toBe("auto");
  expect(getComputedStyle(play).opacity).toBe("0");
  expect(getComputedStyle(add).opacity).toBe("0");
  const removal = favourite.querySelector(".lucide-heart-minus")!;
  expect(getComputedStyle(removal).display).toBe("none");
  await userEvent.tab();
  favourite.focus();
  expect(favourite).toHaveAttribute("title", "Retirer Horizons des favoris");
  expect(getComputedStyle(favourite.querySelector("svg")!).display).toBe("none");
  expect(getComputedStyle(removal).display).toBe("block");
  expect(getComputedStyle(removal).fill).toBe("none");
  await userEvent.click(favourite);
  await waitFor(() => expect(favourite).toHaveAttribute("aria-pressed", "false"));
  favourite.blur();
  expect(getComputedStyle(favourite).borderTopColor).not.toBe(accent);
  expect(getComputedStyle(favourite).opacity).toBe("0");
  expect(getComputedStyle(later).opacity).toBe("1");
  canvasElement.dataset.coverCornersChecked = "passed";
};
export const Grid: Story = { play: interaction };
export const CoverFlow: Story = { args: { flow: true }, play: interaction };
export const Unavailable: Story = { args: { disabled: true } };

export const PersonalGrid: Story = {
  ...Grid,
  decorators: [
    (Story) => (
      <section class="personal-selection-page">
        <Story />
      </section>
    ),
  ],
};
export const List: Story = {
  ...Grid,
  decorators: [
    (Story) => (
      <section class="density-compact">
        <Story />
      </section>
    ),
  ],
};
export const Selected: Story = {
  args: { selected: true },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const label of [
      "Retirer Horizons des favoris",
      "Retirer Horizons de À écouter plus tard",
    ]) {
      const button = canvas.getByRole("button", { name: label });
      expect(getComputedStyle(button).opacity).toBe("1");
      expect(getComputedStyle(button).pointerEvents).toBe("auto");
    }
    for (const label of ["Lire Horizons", "Ajouter Horizons à la suite"])
      expect(getComputedStyle(canvas.getByRole("button", { name: label })).opacity).toBe("0");
    canvasElement.dataset.selectedCoverCornersChecked = "passed";
  },
};

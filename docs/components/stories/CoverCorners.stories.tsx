import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { ListenLaterButtonView } from "../../../src/components/ListenLaterButtonView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
/** Held acknowledgements expose each real cover action's transient state without a native account. */
function CoverCorners(props: { flow?: boolean; disabled?: boolean }) {
  const [selected, setSelected] = createSignal(false),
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
    add = canvas.getByRole("button", { name: "Ajouter Horizons à la suite" });
  const p = play.getBoundingClientRect(),
    l = later.getBoundingClientRect(),
    a = add.getBoundingClientRect();
  expect(a.width).toBe(p.width);
  expect(a.height).toBe(p.height);
  expect(Math.abs(a.right - p.right)).toBeLessThan(1);
  expect(a.top).toBeGreaterThan(p.bottom);
  expect(Math.abs(l.top - p.top)).toBeLessThan(1);
  for (const [index, button] of [later, play, add].entries()) {
    button.focus();
    const before = button.getBoundingClientRect(),
      color = getComputedStyle(button).backgroundColor;
    await userEvent.click(button);
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(getComputedStyle(button).backgroundColor).toBe(color);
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
  canvasElement.dataset.coverCornersChecked = "passed";
};
export const Grid: Story = { play: interaction };
export const CoverFlow: Story = { args: { flow: true }, play: interaction };
export const Unavailable: Story = { args: { disabled: true } };

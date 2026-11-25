import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For, Show } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
const meta = { title: "Review/MediaPolish", parameters: { layout: "fullscreen" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const views = [
  ["Home", "home-dashboard--discovery-widgets", "data-discovery-checked"],
  ["Podcast", "media-podcastepisodes--manual-completion", "data-manual-completion-checked"],
  ["Radio", "media-radiodetail--stream-qualities", "data-stream-qualities-checked"],
  ["MTV", "media-mtv--remaining-height", "data-mtv-height-checked"],
] as const;
/** Nested viewports exercise media queries; one story at a time preserves keyboard focus. */
export const Narrow: Story = {
  render: () => {
    const [selected, select] = createSignal<(typeof views)[number]>(views[0]);
    return (
      <>
        <div class="choices">
          <For each={views}>
            {(view) => (
              <button type="button" onClick={() => select(view)}>
                {view[0]}
              </button>
            )}
          </For>
        </div>
        <Show when={selected()} keyed>
          {([label, id]) => (
            <iframe
              title={`${label} · 390px`}
              height="844"
              style={{
                border: "0",
                "inline-size": "390px",
                "max-inline-size": "none",
                display: "block",
              }}
              src={`./iframe.html?id=${id}&viewMode=story`}
            />
          )}
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    for (const [label, , marker] of views) {
      await userEvent.click(within(canvasElement).getByRole("button", { name: label }));
      await waitFor(
        () =>
          expect(
            canvasElement
              .querySelector<HTMLIFrameElement>("iframe")
              ?.contentDocument?.querySelector(`[${marker}]`)
              ?.getAttribute(marker),
          ).toBe("passed"),
        { timeout: 20000 },
      );
      const frame = canvasElement.querySelector<HTMLIFrameElement>("iframe")!;
      expect(frame.contentWindow!.innerWidth).toBe(390);
      expect(frame.contentDocument!.documentElement.scrollWidth).toBeLessThanOrEqual(390);
    }
    canvasElement.dataset.mediaPolishNarrowChecked = "passed";
  },
};

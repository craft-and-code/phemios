import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal, Show } from "solid-js";
import { M3UToolbar } from "../../../src/components/M3UToolbar";
import { RangeRail } from "../../../src/components/RangeRail";
import { RefreshButton } from "../../../src/components/RefreshButton";
import { Feedback } from "../../../src/components/Feedback";
import { Icon } from "../../../src/components/Icon";
import { m3uInventoryMessage } from "../../../src/library/m3u-files";
import type { M3UKind } from "../../../src/library/m3u-files";
import type { Interval } from "../../../src/library/types";
const meta = {
  title: "Library/M3UToolbar",
  component: M3UToolbar,
  args: { kind: "files", onChoose: () => {}, total: 129, refresh: null },
} satisfies Meta<typeof M3UToolbar>;
export default meta;
type Story = StoryObj<typeof meta>;
function render(width: string, diagnostics = false, ranges = false) {
  const [kind, choose] = createSignal<M3UKind>("files"),
    [years, setYears] = createSignal<Interval>([1986, 1986]),
    [letters, setLetters] = createSignal<Interval>([3, 3]);
  return (
    <section class="page m3u-page" style={{ width, "max-width": "100%" }}>
      <div class="page-sticky-header">
        <M3UToolbar
          kind={kind()}
          onChoose={choose}
          total={129}
          navigation={
            <button class="icon-button quiet" aria-label="Revenir à la liste de lecture">
              <Icon name="back" />
            </button>
          }
          refresh={
            <RefreshButton
              busy={false}
              identity="fixture"
              label="Actualiser les listes M3U"
              onRefresh={() => {}}
            />
          }
        />
      </div>
      <Show when={diagnostics}>
        <Feedback
          persistent
          error
          class="m3u-inventory-notice"
          message={m3uInventoryMessage({
            items: [],
            total: 129,
            unavailable_roots: 0,
            unreadable_directories: 1,
            issues: [
              {
                path: "/music/Library/Locked folder",
                kind: "path_unreadable",
                reason: "permission_denied",
              },
            ],
          })}
        />
      </Show>
      <Show when={ranges}>
        <RangeRail
          label="Années"
          domain={[1980, 2020]}
          value={years()}
          onChange={setYears}
          ticks={[1980, 1990, 2000, 2010, 2020]}
          format={String}
          bins={[{ value: 1986, count: 14 }]}
          countLabel="albums"
        />
        <RangeRail
          label="Alphabet"
          domain={[0, 26]}
          value={letters()}
          onChange={setLetters}
          ticks={[0, 5, 10, 15, 20, 26]}
          format={(i) => "#ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i] ?? "#"}
          bins={[{ value: 3, count: 8 }]}
          countLabel="artistes"
        />
      </Show>
    </section>
  );
}
function geometry(canvasElement: HTMLElement, narrow = false) {
  const canvas = within(canvasElement),
    toolbar = canvasElement.querySelector(".m3u-toolbar")!.getBoundingClientRect();
  const back = canvas
    .getByRole("button", { name: "Revenir à la liste de lecture" })
    .getBoundingClientRect();
  const refresh = canvas
    .getByRole("button", { name: "Actualiser les listes M3U" })
    .getBoundingClientRect();
  const count = canvasElement.querySelector(".m3u-list-count")!.getBoundingClientRect();
  expect(Math.abs(back.left - toolbar.left)).toBeLessThan(1);
  expect(Math.abs(refresh.right - toolbar.right)).toBeLessThan(1);
  expect(refresh.left - count.right).toBeCloseTo(16, 0);
  expect(Math.abs((count.top + count.bottom - refresh.top - refresh.bottom) / 2)).toBeLessThan(1);
  if (!narrow) {
    const choices = canvasElement.querySelector(".choices")!.getBoundingClientRect();
    expect(choices.left - back.right).toBeCloseTo(16, 0);
    expect(Math.abs((choices.top + choices.bottom - back.top - back.bottom) / 2)).toBeLessThan(1);
  }
  expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  canvasElement.dataset.m3uToolbarChecked = "passed";
}
export const Header: Story = {
  render: () => render("800px"),
  play: async ({ canvasElement }) => {
    geometry(canvasElement);
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Exports enregistrés" }));
    expect(canvas.getByRole("button", { name: "Exports enregistrés" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    geometry(canvasElement);
  },
};
export const Narrow: Story = {
  render: () => render("310px"),
  play: ({ canvasElement }) => geometry(canvasElement, true),
};
export const Compact: Story = {
  render: () => render("158px"),
  play: ({ canvasElement }) => geometry(canvasElement, true),
};
export const HeaderAndRanges: Story = {
  render: () => render("800px", false, true),
  play: ({ canvasElement }) => {
    geometry(canvasElement);
    expect(
      [...canvasElement.querySelectorAll(".rail-heading output")].map((el) => el.textContent),
    ).toEqual(["1986", "C"]);
  },
};
export const RefusedDirectory: Story = {
  render: () => render("800px", true),
  play: ({ canvasElement }) => {
    geometry(canvasElement);
    expect(within(canvasElement).getByRole("alert")).toHaveTextContent(
      "/music/Library/Locked folder — Accès refusé",
    );
  },
};

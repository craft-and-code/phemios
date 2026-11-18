import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { FilterBar } from "../../../src/components/FilterBar";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { CoverSize } from "../../../src/components/CoverSize";
import { RecentAlbumsFilter } from "../../../src/components/RecentAlbumsFilter";
import { controlledValue } from "../fixtures/controlled";
import { filters } from "../fixtures/filters";
const meta = {
  title: "Controls/FilterBar",
  component: FilterBar,
  args: {
    value: filters,
    setValue: () => {},
    yearDomain: [1990, 2020],
    histogram: { years: [{ value: 2000, count: 8 }], alphabet: [{ value: 2, count: 8 }] },
    countLabel: "albums",
    resultCount: 8,
    hasUnknownYear: true,
  },
  render: (args) => {
    const [value, change] = controlledValue(() => args.value);
    return <FilterBar {...args} value={value()} setValue={change} />;
  },
} satisfies Meta<typeof FilterBar>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Selection: Story = {
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).queryByText("Fictional album catalogue")).not.toBeInTheDocument();
    const row = canvasElement.querySelector(".filter-options")!;
    const controls = [...row.querySelectorAll("button")];
    const centers = controls.map((element) => {
      const box = element.getBoundingClientRect();
      expect(box.height).toBe(30);
      return box.top + box.height / 2;
    });
    const reference = centers[0]!;
    for (const center of centers) expect(Math.abs(center - reference)).toBeLessThan(1);
    for (const element of row.querySelectorAll("label")) {
      const box = element.getBoundingClientRect();
      expect(Math.abs(box.top + box.height / 2 - reference)).toBeLessThan(1);
    }
    canvasElement.dataset.filterToolbarChecked = "passed";
  },
};

export const HiddenRails: Story = {
  args: { value: { ...filters, mode: "none" } },
  play: async ({ canvasElement }) => {
    const bar = canvasElement.querySelector(".filter-options")!.getBoundingClientRect();
    const surface = canvasElement.querySelector(".filters")!.getBoundingClientRect();
    for (const button of canvasElement.querySelectorAll(".filter-options button")) {
      const box = button.getBoundingClientRect();
      expect(
        Math.abs(box.top + box.height / 2 - (surface.top + (surface.height - 1) / 2)),
      ).toBeLessThan(1);
    }
    const switches = canvasElement.querySelector(".rail-switches")!.getBoundingClientRect();
    const count = canvasElement
      .querySelector(".filter-options > .result-count")!
      .getBoundingClientRect();
    expect(Math.abs(switches.left - bar.left)).toBeLessThan(1);
    expect(Math.abs(count.left + count.width / 2 - (bar.left + bar.width / 2))).toBeLessThan(1);
    expect(canvasElement.querySelector(".filter-context")).toBeNull();
    canvasElement.dataset.filterToolbarChecked = "passed";
  },
};

export const ToggleWithoutMovingControls: Story = {
  args: { value: { ...filters, mode: "none" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const measure = () =>
      [...canvasElement.querySelectorAll(".filter-options button")].map((element) => {
        const box = element.getBoundingClientRect();
        return [box.left, box.top, box.width, box.height];
      });
    const initial = measure();
    for (const name of [
      "Réglette des années",
      "Réglette alphabétique",
      "Réglette des années",
      "Réglette alphabétique",
      "Réglette alphabétique",
      "Réglette des années",
      "Réglette alphabétique",
      "Réglette des années",
    ]) {
      await userEvent.click(canvas.getByRole("button", { name }));
      const next = measure();
      for (let i = 0; i < initial.length; i++)
        for (let j = 0; j < 4; j++)
          expect(Math.abs(next[i]![j]! - initial[i]![j]!)).toBeLessThan(1);
    }
    canvasElement.dataset.filterToolbarChecked = "passed";
  },
};
export const NarrowToggle: Story = {
  ...ToggleWithoutMovingControls,
  decorators: [
    (Story) => (
      <div style={{ width: "420px" }}>
        <Story />
      </div>
    ),
  ],
};

export const CompactCatalogue: Story = {
  args: { value: { ...filters, mode: "none" } },
  decorators: [
    (Story) => (
      <main style={{ width: "200px", "max-width": "100%" }}>
        <Story />
        <div class="catalog-tools">
          <CoverSize value={150} disabled={false} onChange={() => {}} />
          <span />
          <CatalogActions
            leading={<RecentAlbumsFilter active={false} onToggle={() => {}} />}
            reverse={false}
            compact={false}
            onCompact={() => {}}
            onReverse={() => {}}
            onGrid={() => {}}
            onCoverFlow={() => {}}
          >
            <button type="button" class="icon-button" aria-label="Créer une collection" />
          </CatalogActions>
        </div>
      </main>
    ),
  ],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const host = canvasElement.querySelector("main")!;
    const bounds = host.getBoundingClientRect();
    const check = () => {
      for (const control of host.querySelectorAll(
        ".filter-options :is(button, label), .catalog-tools :is(button, input)",
      )) {
        const rect = control.getBoundingClientRect();
        expect(rect.width).toBeGreaterThan(0);
        expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
        expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
      }
      expect(host.scrollWidth).toBeLessThanOrEqual(host.clientWidth + 1);
    };
    check();
    await userEvent.click(canvas.getByRole("button", { name: "Réglette des années" }));
    expect(canvas.getByRole("checkbox", { name: "Inclure les dates inconnues" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Réglette alphabétique" }));
    check();
    for (const rail of host.querySelectorAll(".range-rail")) {
      const ticks = [...rail.querySelectorAll(".rail-ticks button")]
        .map((button) => button.getBoundingClientRect())
        .filter((rect) => rect.width > 0);
      expect(ticks.length).toBeGreaterThanOrEqual(2);
      for (const [index, tick] of ticks.entries()) {
        const next = ticks[index + 1];
        if (next) expect(tick.right).toBeLessThanOrEqual(next.left + 1);
      }
    }
    canvasElement.dataset.compactCatalogueChecked = "passed";
  },
};

// An asynchronous indexed browse must not announce zero results before its reply.
export const PendingResultCount: Story = {
  args: { value: { ...filters, mode: "none" }, resultCount: undefined },
  render: (args) => {
    const [count, setCount] = createSignal<number>();
    return (
      <>
        <FilterBar {...args} resultCount={count()} />
        <button type="button" onClick={() => setCount(62)}>
          Confirm result
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const region = canvas.getByRole("status");
    expect(region).toBeEmptyDOMElement();
    await userEvent.click(canvas.getByRole("button", { name: "Confirm result" }));
    expect(region).toHaveTextContent("62 résultat(s)");
    canvasElement.dataset.filterToolbarChecked = "passed";
  },
};

export const UnavailableHistogram: Story = {
  args: { histogram: undefined, value: { ...filters, mode: "years" } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText(/Répartition indisponible/)).toBeVisible();
    expect(canvas.queryByRole("button", { name: "2000 : 0 albums" })).toBeNull();
    const bin = canvas.getByRole("button", { name: /^2000$/ });
    bin.focus();
    await userEvent.keyboard("{Enter}");
    expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2000");
    canvasElement.dataset.histogramUnavailableChecked = "passed";
  },
};

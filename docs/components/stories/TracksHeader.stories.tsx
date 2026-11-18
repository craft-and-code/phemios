import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect } from "storybook/test";
import { TracksHeader } from "../../../src/components/TracksHeader";
import { Pagination } from "../../../src/components/Pagination";
import { FilterBar } from "../../../src/components/FilterBar";
import { filters } from "../fixtures/filters";
const meta = {
  title: "Foundation/TracksHeader",
  component: TracksHeader,
  args: {
    total: 200,
    offset: 0,
    size: 50,
    sizes: [25, 50, 100, 200],
    busy: false,
    pending: false,
    onRefresh: () => {},
    onCancel: () => {},
    onSize: () => {},
  },
} satisfies Meta<typeof TracksHeader>;
export default meta;
type Story = StoryObj<typeof meta>;
export const FixedWhileScrolling: Story = {
  render: (args) => (
    <main class="component-sticky" style={{ height: "480px" }}>
      <section class="page result-page tracks-page">
        <TracksHeader {...args} />
        <div class="tracks-results" tabIndex={0}>
          <ol class="track-list">
            {Array.from({ length: 50 }, (_, i) => (
              <li class="track-row">
                <div class="track-main-row">
                  <div class="track-heading">Piste {i + 1}</div>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <Pagination
          {...(args.total === undefined ? {} : { total: args.total })}
          offset={args.offset}
          size={args.size}
          count={args.size}
          onOffset={() => {}}
        />
      </section>
    </main>
  ),
  play: async ({ canvasElement }) => {
    const header = canvasElement.querySelector(".page-sticky-header")!,
      scroller = canvasElement.querySelector<HTMLElement>(".tracks-results")!,
      controls = canvasElement.querySelector(".tracks-header-controls")!;
    const [first, second] = scroller.querySelectorAll(".track-list > .track-row");
    expect(getComputedStyle(first!).borderTopWidth).toBe("0px");
    expect(getComputedStyle(second!).borderTopWidth).toBe("1px");
    const top = header.getBoundingClientRect().top;
    scroller.scrollTop = 200;
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(header.getBoundingClientRect().top).toBe(top);
    expect(getComputedStyle(controls).gap).toBe("8px");
    expect(getComputedStyle(controls).marginTop).toBe("0px");
    expect(header.contains(canvasElement.querySelector(".pagination-controls"))).toBe(false);
    const arrows = canvasElement.querySelectorAll(".pagination-controls button svg");
    expect(arrows[0]).toHaveClass("lucide-arrow-left");
    expect(arrows[1]).toHaveClass("lucide-arrow-right");
    expect(header.contains(canvasElement.querySelector(".track-page-size"))).toBe(true);
    expect(
      header.querySelectorAll("button[title='Précédentes'], button[title='Suivantes']").length,
    ).toBe(0);
    expect(parseFloat(getComputedStyle(scroller).paddingRight)).toBeGreaterThanOrEqual(12);
    canvasElement.dataset.trackDividersChecked = "passed";
  },
};

export const CompactControls: Story = {
  render: (args) => (
    <main
      class="component-sticky"
      style={{ width: "200px", height: "460px", "--content-height": "460px" }}
    >
      <section class="page result-page tracks-page">
        <TracksHeader
          {...args}
          filters={
            <FilterBar
              yearDomain={[1990, 2020]}
              value={{ ...filters, mode: "both" }}
              setValue={() => {}}
              histogram={{ years: [], alphabet: [] }}
              countLabel="pistes"
              resultCount={args.total}
              hasUnknownYear
            />
          }
        >
          <div class="catalog-actions">
            <button class="icon-button" type="button" aria-label="Inverser l’ordre des pistes" />
            <button class="icon-button" type="button" aria-label="Créer une collection" />
          </div>
        </TracksHeader>
        <div class="tracks-results">
          {Array.from({ length: 25 }, (_, i) => (
            <p>Example track {i + 1}</p>
          ))}
        </div>
      </section>
    </main>
  ),
  play: ({ canvasElement }) => {
    const heading = canvasElement.querySelector<HTMLElement>(".tracks-heading")!;
    const bounds = heading.getBoundingClientRect();
    for (const control of heading.querySelectorAll("button")) {
      const rect = control.getBoundingClientRect();
      expect(rect.width).toBeGreaterThanOrEqual(24);
      expect(rect.left).toBeGreaterThanOrEqual(bounds.left - 1);
      expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
    }
    expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth + 1);
    const selectedSize = heading.querySelector<HTMLElement>("[role=combobox] > span")!;
    expect(selectedSize.scrollWidth).toBeLessThanOrEqual(selectedSize.clientWidth + 1);
    const header = canvasElement.querySelector<HTMLElement>(".page-sticky-header")!;
    const results = canvasElement.querySelector<HTMLElement>(".tracks-results")!;
    expect(header.scrollHeight).toBeGreaterThan(header.clientHeight);
    expect(results.clientHeight).toBeGreaterThan(100);
    header.scrollTop = header.scrollHeight;
    expect(header.scrollTop).toBeGreaterThan(0);
    canvasElement.dataset.compactTracksChecked = "passed";
  },
};

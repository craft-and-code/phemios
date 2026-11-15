import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { RangeRail } from "../../../src/components/RangeRail";
import { controlledValue } from "../fixtures/controlled";
import { t } from "../../../src/i18n";
import { railPointer } from "../fixtures/rail-pointer";
import { adaptiveRailLabels } from "../fixtures/rail-label-gesture";
const meta = {
  title: "Controls/RangeRail",
  component: RangeRail,
  args: {
    label: "Années",
    domain: [1990, 2020],
    value: [2000, 2010],
    ticks: [1990, 2000, 2010, 2020],
    format: (value: number) => String(value),
    bins: [
      { value: 2000, count: 8 },
      { value: 2005, count: 12 },
      { value: 2010, count: 2 },
    ],
    countLabel: "albums",
    resultCount: 22,
    onChange: () => {},
  },
  render: (args) => {
    const [value, change] = controlledValue(() => args.value);
    return <RangeRail {...args} value={value()} onChange={change} />;
  },
} satisfies Meta<typeof RangeRail>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Years: Story = {};
export const Alphabet: Story = {
  args: {
    label: "Alphabet",
    domain: [0, 26],
    value: [2, 12],
    ticks: [0, 5, 10, 15, 20, 26],
    format: (i) => "#ABCDEFGHIJKLMNOPQRSTUVWXYZ"[i] ?? "#",
    bins: [
      { value: 2, count: 8 },
      { value: 5, count: 12 },
    ],
  },
};
export const KeyboardBand: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(
      canvas.getByRole("button", { name: t("Déplacer la sélection {0}", "Années") }),
    );
    await userEvent.keyboard("{ArrowRight}");
    await expect(canvas.getByRole("slider", { name: t("{0} : début", "Années") })).toHaveValue(
      "2001",
    );
    await expect(canvas.getByRole("slider", { name: t("{0} : fin", "Années") })).toHaveValue(
      "2011",
    );
  },
};

export const DiagonalYears: Story = {
  args: { value: [2000, 2002] },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const gesture = railPointer(canvasElement.querySelector(".range-rail")!);
    try {
      gesture.start(gesture.x, gesture.y);
      gesture.lose();
      gesture.move(gesture.x + gesture.width / 3, gesture.y + 160);
      expect(canvas.getByRole("slider", { name: "Années : début" })).toHaveValue("2010");
      expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2012");
      expect(gesture.band).toHaveFocus();
      gesture.up(gesture.x + gesture.width / 2, gesture.y - 160);
      expect(canvas.getByRole("slider", { name: "Années : début" })).toHaveValue("2015");
      expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2017");
      gesture.move(gesture.x, gesture.y);
      expect(canvas.getByRole("slider", { name: "Années : début" })).toHaveValue("2015");
    } finally {
      gesture.restore();
    }
  },
};

export const DiagonalAlphabet: Story = {
  args: { ...Alphabet.args, value: [2, 4] },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const gesture = railPointer(canvasElement.querySelector(".range-rail")!);
    try {
      gesture.start(gesture.x, gesture.y);
      gesture.lose();
      gesture.move(gesture.x + gesture.width / 2, gesture.y - 160);
      expect(canvas.getByRole("slider", { name: "Alphabet : début" })).toHaveValue("15");
      expect(canvas.getByRole("slider", { name: "Alphabet : fin" })).toHaveValue("17");
      gesture.up(gesture.x + gesture.width, gesture.y + 160);
      expect(canvas.getByRole("slider", { name: "Alphabet : début" })).toHaveValue("24");
      expect(canvas.getByRole("slider", { name: "Alphabet : fin" })).toHaveValue("26");
    } finally {
      gesture.restore();
    }
  },
};

export const PaintYears: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rail = canvasElement.querySelector<HTMLElement>(".range-rail")!;
    const gesture = railPointer(rail);
    const first = canvas.getByRole("button", { name: "2000 : 8 albums" });
    const end = canvas.getByRole("button", { name: "2005 : 12 albums" });
    const at = (year: number) => gesture.left + ((year - 1990) / 30) * gesture.width;
    try {
      await userEvent.hover(end);
      expect(canvas.getByRole("tooltip")).toHaveTextContent("2005 · 12 albums");
      gesture.press(first, at(2000), gesture.y - 25);
      expect(canvas.getByRole("slider", { name: "Années : début" })).toHaveValue("2000");
      expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2000");
      expect(rail.querySelectorAll(".rail-ticks button")).toHaveLength(0);
      gesture.move(at(2005), gesture.y - 25);
      expect(
        [...rail.querySelectorAll(".rail-active-tick[data-visible=true]")].map(
          (node) => node.textContent,
        ),
      ).toEqual(["2000", "2005"]);
      expect(canvas.getByRole("tooltip")).toHaveTextContent("2005 · 12 albums");
      gesture.up(at(2005), gesture.y - 25);
      expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2005");
      expect(rail.querySelectorAll(".rail-ticks button")).toHaveLength(4);
      // The click following a pointer gesture must not collapse the painted interval.
      first.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
      expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2005");
      await userEvent.keyboard("{Enter}");
      expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2000");
    } finally {
      gesture.restore();
    }
  },
};

export const PaintAlphabetTouch: Story = {
  args: { ...Alphabet.args },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rail = canvasElement.querySelector<HTMLElement>(".range-rail")!;
    const gesture = railPointer(rail);
    const start = canvas.getByRole("button", { name: "F : 0 albums" });
    const at = (letter: number) => gesture.left + (letter / 26) * gesture.width;
    try {
      gesture.press(start, at(6), gesture.y - 25, "touch");
      gesture.lose();
      gesture.move(at(2), gesture.y + 100);
      expect(canvas.getByRole("slider", { name: "Alphabet : début" })).toHaveValue("2");
      expect(canvas.getByRole("slider", { name: "Alphabet : fin" })).toHaveValue("6");
      expect(
        [...rail.querySelectorAll(".rail-active-tick[data-visible=true]")].map(
          (node) => node.textContent,
        ),
      ).toEqual(["B", "F"]);
      gesture.up(at(1), gesture.y + 100);
      expect(canvas.getByRole("slider", { name: "Alphabet : début" })).toHaveValue("1");
      expect(rail.querySelectorAll(".rail-ticks button")).toHaveLength(6);
    } finally {
      gesture.restore();
    }
  },
};

export const ActiveThumbLabels: Story = {
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const rail = canvasElement.querySelector<HTMLElement>(".range-rail")!;
    const gesture = railPointer(rail);
    const left = canvas.getByRole("slider", { name: "Années : début" });
    const right = canvas.getByRole("slider", { name: "Années : fin" });
    const at = (year: number) => gesture.left + ((year - 1990) / 30) * gesture.width;
    try {
      gesture.press(left, at(2000), gesture.y);
      gesture.move(at(1995), gesture.y);
      expect(rail.querySelectorAll(".rail-ticks button")).toHaveLength(0);
      expect(rail.querySelectorAll(".rail-active-tick[data-visible=true]")).toHaveLength(1);
      expect(rail.querySelector(".rail-active-tick[data-visible=true]")).toHaveTextContent("1995");
      gesture.up(at(1995), gesture.y);
      gesture.press(right, at(2010), gesture.y);
      gesture.move(at(2015), gesture.y);
      expect(rail.querySelectorAll(".rail-active-tick[data-visible=true]")).toHaveLength(1);
      expect(rail.querySelector(".rail-active-tick[data-visible=true]")).toHaveTextContent("2015");
      gesture.up(at(2015), gesture.y);
      expect(rail.querySelectorAll(".rail-active-tick[data-visible=true]")).toHaveLength(0);
      expect(rail.querySelectorAll(".rail-ticks button")).toHaveLength(4);
    } finally {
      gesture.restore();
    }
  },
};

export const DenseYears: Story = {
  args: { domain: [1800, 2020], ticks: [1800, 1844, 1888, 1932, 1976, 2020] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const histogram = canvasElement.querySelector(".rail-histogram")!.getBoundingClientRect();
    const bins = [...canvasElement.querySelectorAll(".histogram-bin")];
    expect(bins[0]!.getBoundingClientRect().left).toBeGreaterThanOrEqual(histogram.left);
    expect(bins.at(-1)!.getBoundingClientRect().right).toBeLessThanOrEqual(histogram.right + 1);
    await userEvent.click(canvas.getByRole("button", { name: "1900 : 0 albums" }));
    expect(canvas.getByRole("slider", { name: "Années : début" })).toHaveValue("1900");
    expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("1900");
    expect(canvasElement.querySelector("output")).toHaveTextContent(/^1900$/);
    const instruction = canvas
      .getByText("Cliquez ou glissez sur les barres")
      .getBoundingClientRect();
    const ticks = canvasElement.querySelector(".rail-ticks")!.getBoundingClientRect();
    expect(instruction.top).toBeGreaterThanOrEqual(ticks.bottom);
    expect(
      Math.abs((instruction.left + instruction.right - ticks.left - ticks.right) / 2),
    ).toBeLessThan(2);
    canvasElement.dataset.singleRangeChecked = "passed";
  },
};

export const AdaptiveLabels: Story = {
  args: { domain: [1900, 2020], ticks: [1900, 1940, 1980, 2020] },
  play: ({ canvasElement }) => adaptiveRailLabels(canvasElement),
};

export const ResetSelection: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const reset = canvas.getByRole("button", { name: t("Réinitialiser {0}", "Années") });
    await expect(reset).toBeEnabled();
    await userEvent.click(reset);
    await expect(canvas.getByRole("slider", { name: t("{0} : début", "Années") })).toHaveValue(
      "1990",
    );
    await expect(canvas.getByRole("slider", { name: t("{0} : fin", "Années") })).toHaveValue(
      "2020",
    );
    await expect(reset).toBeDisabled();
  },
};

export const SingleLetter: Story = {
  args: { ...Alphabet.args, value: [3, 3] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvasElement.querySelector("output")).toHaveTextContent(/^C$/);
    await userEvent.click(canvas.getByRole("button", { name: "E : 12 albums" }));
    expect(canvasElement.querySelector("output")).toHaveTextContent(/^E$/);
    canvasElement.dataset.singleRangeChecked = "passed";
  },
};

export const RefreshWhileDragging: Story = {
  render: (args) => {
    const [value, setValue] = createSignal(args.value);
    const [bins, setBins] = createSignal(args.bins);
    return (
      <RangeRail
        {...args}
        value={value()}
        bins={bins()}
        onChange={(next) => {
          setValue(next);
          setBins([{ value: 2005, count: 3 }]);
        }}
      />
    );
  },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const gesture = railPointer(canvasElement.querySelector(".range-rail")!);
    const from = gesture.left + gesture.width / 3;
    const to = gesture.left + gesture.width / 2;
    const bin = canvas.getByRole("button", { name: "2000 : 8 albums" });
    try {
      gesture.press(bin, from, gesture.y);
      gesture.move(to, gesture.y);
      expect(bin).toHaveAccessibleName("2000 : 8 albums");
      expect(canvas.getByRole("slider", { name: "Années : fin" })).toHaveValue("2005");
      gesture.up(to, gesture.y);
      expect(bin).toHaveAccessibleName("2000 : 0 albums");
    } finally {
      gesture.restore();
    }
    canvasElement.dataset.histogramDragChecked = "passed";
  },
};

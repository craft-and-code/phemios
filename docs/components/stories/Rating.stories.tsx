import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { StarRating } from "../../../src/components/StarRating";
import { controlledValue } from "../fixtures/controlled";

const meta = {
  title: "Controls/StarRating",
  component: StarRating,
  args: { onChange: () => {}, value: 3, label: "Fictional album rating" },
  argTypes: {
    value: { control: { type: "number", min: 0, max: 5 } },
    floor: { control: { type: "number", min: 0, max: 5 } },
    onChange: { control: false },
  },
  render: (args) => {
    const [value, change] = controlledValue(() => args.value);
    return (
      <>
        <StarRating {...args} value={value()} onChange={change} />
        <output class="component-readout">{value() ?? "Unrated"}</output>
      </>
    );
  },
  parameters: {
    docs: {
      description: {
        component:
          "The real compact overlapping rating buttons. Pointer hover previews the cumulative value without changing its saved or accessible rating; leaving restores that value. Touch commits on tap without a sticky hover. Selecting the current rating clears it, except when an explicit filter floor protects its minimum.",
      },
    },
  },
} satisfies Meta<typeof StarRating>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ToggleRating: Story = {};
export const MinimumFilter: Story = { args: { value: 1, floor: 1 } };

export const HoverPreview: Story = {
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement),
      buttons = canvas.getAllByRole("button"),
      readout = canvas.getByRole("status");
    const selected = () =>
      buttons.map((button) => getComputedStyle(button.querySelector("svg")!).fill !== "none");
    const accent = getComputedStyle(buttons[0]!).color;
    const neutral = getComputedStyle(buttons[4]!).color;
    expect(selected()).toEqual([true, true, true, false, false]);
    await user.hover(buttons[4]!);
    expect(selected()).toEqual([false, false, false, false, false]);
    expect(buttons.map((button) => getComputedStyle(button).color)).toEqual(Array(5).fill(accent));
    expect(readout).toHaveTextContent("3");
    await user.hover(buttons[1]!);
    expect(selected()).toEqual([false, false, false, false, false]);
    expect(buttons.map((button) => getComputedStyle(button).color)).toEqual([
      accent,
      accent,
      neutral,
      neutral,
      neutral,
    ]);
    expect(buttons[2]!).toHaveAttribute("aria-pressed", "true");
    expect(readout).toHaveTextContent("3");
    await user.unhover(buttons[1]!);
    expect(selected()).toEqual([true, true, true, false, false]);
    await user.click(buttons[2]!);
    await user.unhover(buttons[2]!);
    expect(readout).toHaveTextContent("Unrated");
    expect(selected()).toEqual([false, false, false, false, false]);
    canvasElement.dataset.ratingHoverChecked = "passed";
  },
};
export const EmptyHoverAndTouch: Story = {
  args: { value: null },
  play: async ({ canvasElement }) => {
    const user = userEvent.setup();
    const canvas = within(canvasElement),
      buttons = canvas.getAllByRole("button");
    const selected = () =>
      buttons.filter((button) => getComputedStyle(button.querySelector("svg")!).fill !== "none")
        .length;
    await user.hover(buttons[3]!);
    expect(selected()).toBe(0);
    expect(getComputedStyle(buttons[0]!).color).toBe(getComputedStyle(buttons[3]!).color);
    expect(getComputedStyle(buttons[0]!).color).not.toBe(getComputedStyle(buttons[4]!).color);
    expect(canvas.getByRole("status")).toHaveTextContent("Unrated");
    await user.unhover(buttons[3]!);
    expect(selected()).toBe(0);
    await user.pointer({ keys: "[TouchA>]", target: buttons[1]! });
    expect(selected()).toBe(0);
    await user.pointer({ keys: "[/TouchA]", target: buttons[1]! });
    expect(canvas.getByRole("status")).toHaveTextContent("2");
    expect(selected()).toBe(2);
    canvasElement.dataset.ratingTouchChecked = "passed";
  },
};

export const OutlinedHover: Story = {
  args: { value: null },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      buttons = canvas.getAllByRole("button");
    await userEvent.hover(buttons[3]!);
    for (const button of buttons)
      expect(getComputedStyle(button.querySelector("svg")!).fill).toBe("none");
    expect(canvas.getByRole("status")).toHaveTextContent("Unrated");
    canvasElement.dataset.ratingOutlineChecked = "passed";
  },
};

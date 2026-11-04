import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { AlbumDiscFilter } from "../../../src/components/AlbumDiscFilter";
const meta = {
  title: "Media/AlbumDiscs",
  component: AlbumDiscFilter,
  args: {
    discs: [1, 2, 3, 4].map((disc) => ({ disc })),
    value: undefined,
    disabled: false,
    onChange: () => {},
    onPlay: () => {},
  },
  render: (args) => {
    const [disc, select] = createSignal<number | null | undefined>(args.value),
      [playing, play] = createSignal("");
    return (
      <>
        <AlbumDiscFilter
          discs={args.discs}
          disabled={args.disabled}
          value={disc()}
          onChange={select}
          onPlay={(value) => play(`CD ${value}`)}
        />
        <output aria-label="Lecture demandée">{playing()}</output>
      </>
    );
  },
} satisfies Meta<typeof AlbumDiscFilter>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ChooseDisc: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.queryByRole("button", { name: "Lire le CD 2" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "CD 2" }));
    await expect(canvas.getByRole("button", { name: "CD 2" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Lire le CD 2" }));
    await expect(canvas.getByLabelText("Lecture demandée")).toHaveTextContent("CD 2");
    await userEvent.click(canvas.getByRole("button", { name: "Tous" }));
    await expect(canvas.queryByRole("button", { name: "Lire le CD 2" })).toBeNull();
  },
};

/** Measure rendered controls, including inherited production CSS margins. */
function assertPlayGeometry(canvasElement: HTMLElement, sameRow: boolean) {
  const canvas = within(canvasElement);
  const bar = canvasElement.querySelector<HTMLElement>(".album-disc-filters")!;
  const play = canvas.getByRole("button", { name: "Lire le CD 2" }).getBoundingClientRect();
  const chip = canvas.getByRole("button", { name: "CD 2" }).getBoundingClientRect();
  const bounds = bar.getBoundingClientRect();
  const choices = canvas.getByRole("group", { name: "Disques du coffret" }).getBoundingClientRect();
  expect(play.left - choices.right).toBeGreaterThanOrEqual(12);
  expect(play.left - choices.right).toBeLessThanOrEqual(20);
  expect(play.right).toBeLessThanOrEqual(bounds.right + 1);
  expect(play.width).toBeLessThanOrEqual(30);
  if (sameRow)
    expect(Math.abs(play.top + play.height / 2 - chip.top - chip.height / 2)).toBeLessThan(1);
  expect(bar.scrollWidth).toBeLessThanOrEqual(bar.clientWidth + 1);
  expect(play.width).toBe(play.height);
}
export const AlignedPlay: Story = {
  args: { value: 2 },
  play: async ({ canvasElement }) => {
    assertPlayGeometry(canvasElement, true);
    const bar = canvasElement.querySelector<HTMLElement>(".album-disc-filters")!;
    const height = bar.getBoundingClientRect().height;
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Tous" }));
    expect(Math.abs(bar.getBoundingClientRect().height - height)).toBeLessThan(1);
    canvasElement.dataset.discGeometryChecked = "passed";
  },
};
export const Narrow: Story = {
  args: { value: 2, discs: [1, 2, 3, 4, null].map((disc) => ({ disc })) },
  decorators: [
    (Story) => (
      <div style={{ width: "260px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
  play: ({ canvasElement }) => {
    assertPlayGeometry(canvasElement, false);
    canvasElement.dataset.discGeometryChecked = "passed";
  },
};

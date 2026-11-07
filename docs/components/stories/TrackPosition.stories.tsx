import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { TrackPosition } from "../../../src/components/TrackPosition";

const meta = {
  title: "Catalog/TrackPosition",
  component: TrackPosition,
  args: {
    album: { reference: "release:story-album", title: "Horizons" },
    track: 1,
    next: { reference: "track:story-next", title: "Night sky" },
  },
} satisfies Meta<typeof TrackPosition>;
export default meta;
type Story = StoryObj<typeof meta>;

export const FirstTrack: Story = {
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const previous = canvas.getByRole("button", { name: "Piste précédente" });
    const next = canvas.getByRole("link", { name: "Piste suivante" });
    expect(previous).toBeDisabled();
    expect(next).toHaveAttribute("href", "#/track/track%3Astory-next");
    expect(getComputedStyle(previous).borderTopColor).toBe("rgba(0, 0, 0, 0)");
    const center = (element: Element) => {
      const rect = element.getBoundingClientRect();
      return rect.top + rect.height / 2;
    };
    const number = canvasElement.querySelector(".track-position-number")!;
    expect(Math.abs(center(previous) - center(number))).toBeLessThan(1);
    expect(Math.abs(center(next) - center(number))).toBeLessThan(1);
    canvasElement.dataset.trackPositionChecked = "passed";
  },
};

export const LastTrackNarrow: Story = {
  args: {
    album: {
      reference: "release:story-album",
      title: "A long album title that wraps in this narrow host",
    },
    disc: 2,
    track: 13,
    previous: { reference: "track:story-previous", title: "Blue horizon" },
    next: undefined,
  },
  decorators: [
    (Story) => (
      <div style={{ width: "200px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const previous = canvas.getByRole("link", { name: "Piste précédente" });
    const next = canvas.getByRole("button", { name: "Piste suivante" });
    const row = canvasElement.querySelector(".track-position-index")!;
    const frame = row.getBoundingClientRect();
    expect(next).toBeDisabled();
    expect(previous).toHaveAttribute("href", "#/track/track%3Astory-previous");
    expect(getComputedStyle(next).borderTopColor).toBe("rgba(0, 0, 0, 0)");
    expect(next.getBoundingClientRect().right).toBeLessThanOrEqual(frame.right + 1);
    expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
    canvasElement.dataset.trackPositionChecked = "passed";
  },
};

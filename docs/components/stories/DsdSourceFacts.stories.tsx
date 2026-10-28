import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { DsdSourceFacts } from "../../../src/components/DsdSourceFacts";
const meta = {
  title: "Catalog/DsdSourceFacts",
  component: DsdSourceFacts,
  args: {
    properties: {
      codec: "dsd",
      dsd: {
        label: "DSD64",
        native_pcm: true,
        listening_rate: 88200,
        measurement_rate: 352800,
        reason: null,
      },
    },
  },
} satisfies Meta<typeof DsdSourceFacts>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ConvertedListening: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("heading", { name: "DSD64" })).toBeVisible();
    expect(canvasElement.textContent).toContain("PCM");
    expect(canvasElement.textContent).toContain("88");
  },
};
export const Dsd128: Story = {
  args: {
    properties: {
      codec: "dsd",
      dsd: {
        label: "DSD128",
        native_pcm: true,
        listening_rate: 88200,
        measurement_rate: 705600,
        reason: null,
      },
    },
  },
};
export const UnsupportedClock: Story = {
  args: {
    properties: {
      codec: "dsd",
      dsd: {
        label: "DSD256",
        native_pcm: false,
        listening_rate: null,
        measurement_rate: null,
        reason: "unsupported_clock",
      },
    },
  },
};
export const OlderEngine: Story = { args: { properties: { codec: "dsd" } } };

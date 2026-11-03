import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, waitFor } from "storybook/test";
import { StationLogo } from "../../../src/components/StationLogo";
import { stationLogoBytes } from "../fixtures/station-logo";
const meta = {
  title: "Media/StationLogo",
  component: StationLogo,
  args: { uuid: "fictional-station", load: () => stationLogoBytes() },
} satisfies Meta<typeof StationLogo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const WithImage: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("img")?.naturalWidth).toBe(40));
    canvasElement.dataset.logoChecked = "passed";
  },
};
export const Unavailable: Story = {
  args: {
    load: async () => {
      throw Error("No public logo");
    },
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector(".station-logo svg")).not.toBeNull());
    expect(canvasElement.querySelector("img")).toBeNull();
  },
};

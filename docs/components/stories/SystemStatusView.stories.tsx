import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { SystemStatusView } from "../../../src/components/SystemStatusView";
import {
  supportCatalogue,
  supportHostFacts,
  supportPlayback,
} from "../../../src/library/support-report";

const meta = {
  title: "Tools/SystemStatus",
  component: SystemStatusView,
  args: {
    host: supportHostFacts({
      os: "macos",
      osVersion: "26.1",
      architecture: "aarch64",
      cpuModel: "Apple M4",
      memoryBytes: 24 * 2 ** 30,
      thermalState: "fair",
      appStorage: {
        freeBytes: 155 * 2 ** 30,
        capacityBytes: 500 * 2 ** 30,
        libraryBytes: 125 * 2 ** 30,
      },
    }),
    playback: supportPlayback({ status: "paused", sample_rate: 44100 }, "dsp"),
    radio: "playing",
    podcast: "idle",
    summary: supportCatalogue({ tracks: 512, releases: 43, artists: 35 }),
    storage: "sqlite",
    database: "responding",
    analysis: "idle",
    pending: false,
    canRefresh: true,
    refreshing: false,
    onRefresh: () => {},
    onCancel: () => {},
  },
} satisfies Meta<typeof SystemStatusView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Narrow: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    await expect(screen.getByText("Radio · Lecture")).toBeVisible();
    await expect(screen.getByText("Modéré")).toBeVisible();
    await expect(screen.getByText("SQLite")).toBeVisible();
    await expect(screen.getByText("Répond")).toBeVisible();
    await expect(screen.getByText("Au repos")).toBeVisible();
    const volume = within(screen.getByRole("table", { name: "Volume de l’application" }));
    await expect(volume.getByRole("rowheader", { name: "CDthèque sur ce volume" })).toBeVisible();
    await expect(volume.getByText(/125 Gio/)).toBeVisible();
    await expect(volume.getByText(/220 Gio/)).toBeVisible();
    await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.systemStatusChecked = "passed";
  },
};

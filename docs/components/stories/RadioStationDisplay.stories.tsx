import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { RadioStationDisplay } from "../../../src/components/RadioStationDisplay";
import { stationLogoBytes } from "../fixtures/station-logo";
const station = {
  uuid: "fictional-station",
  name: "Example FM",
  country: "Fictional country",
  tags: "",
  codec: "MP3",
  bitrate: 128,
};
const meta = {
  title: "Media/RadioStationDisplay",
  component: RadioStationDisplay,
  args: { station, position: 1, loadLogo: () => stationLogoBytes() },
  render: (args) => (
    <div class="radio-tuner">
      <RadioStationDisplay {...args} />
    </div>
  ),
} satisfies Meta<typeof RadioStationDisplay>;
export default meta;
type Story = StoryObj<typeof meta>;
export const WithLogo: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector("img")?.naturalWidth).toBe(40));
    expect(within(canvasElement).getByText("Example FM")).toBeInTheDocument();
    canvasElement.dataset.radioLogoChecked = "passed";
  },
};
export const UnavailableLogo: Story = {
  args: {
    loadLogo: async () => {
      throw Error("No public logo");
    },
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector(".station-logo > svg")).not.toBeNull());
    expect(canvasElement.querySelector("img")).toBeNull();
    expect(within(canvasElement).getByText("Example FM")).toBeInTheDocument();
    canvasElement.dataset.radioLogoChecked = "passed";
  },
};
export const StationChanges: Story = {
  render: (args) => {
    const [selected, setSelected] = createSignal(station);
    return (
      <>
        <button
          onClick={() => setSelected({ ...station, uuid: "next-station", name: "Another FM" })}
        >
          Next station
        </button>
        <RadioStationDisplay
          {...args}
          station={selected()}
          loadLogo={(uuid) =>
            stationLogoBytes(uuid === station.uuid ? "R" : "N", uuid === station.uuid ? 40 : 48)
          }
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() => expect(canvasElement.querySelector("img")?.naturalWidth).toBe(40));
    await userEvent.click(c.getByRole("button", { name: "Next station" }));
    await waitFor(() => expect(canvasElement.querySelector("img")?.naturalWidth).toBe(48));
    expect(c.getByText("Another FM")).toBeInTheDocument();
    expect(c.queryByText("Example FM")).not.toBeInTheDocument();
    const logo = canvasElement.querySelector(".station-logo")!.getBoundingClientRect();
    expect(logo.width).toBe(36);
    expect(logo.height).toBe(36);
    canvasElement.dataset.radioLogoChecked = "passed";
  },
};

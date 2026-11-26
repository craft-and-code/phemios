import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { PlaybackMeterSettings } from "../../../src/components/PlaybackMeterSettings";
import type { PlaybackMeterMode } from "../../../src/library/playback-meter-preference";
const meta = {
  title: "Settings/PlaybackMeter",
  render: () => {
    const [mode, setMode] = createSignal<PlaybackMeterMode>("rms-peak");
    return (
      <div class="settings-page">
        <PlaybackMeterSettings
          mode={mode()}
          error=""
          onChange={(value) => setMode(value as PlaybackMeterMode)}
        />
      </div>
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Selection: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(canvasElement.querySelector("select")).toBeNull();
    await userEvent.click(c.getByRole("combobox", { name: "Indicateur sous la pochette" }));
    await userEvent.click(within(document.body).getByRole("option", { name: "PPM IIb (EBU)" }));
    expect(c.getByRole("combobox")).toHaveTextContent("PPM IIb (EBU)");
    canvasElement.dataset.meterChoice = "passed";
  },
};

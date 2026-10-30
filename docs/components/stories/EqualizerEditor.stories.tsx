import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { EqualizerEditor } from "../../../packages/ui";
import fixtures from "../fixtures/equalizer-views.json";
/** Real SDK responses, not a second implementation of filters in the explorer. */
async function inspect(text: string, rate: number) {
  const controls = JSON.parse(text).equalizer ?? fixtures[0]!.view.equalizer;
  const fixture = fixtures.find(
    (item) => JSON.stringify(item.view.equalizer) === JSON.stringify(controls),
  );
  if (rate !== 48000 || !fixture)
    throw Error("This isolated story supports only the recorded Aède configurations at 48 kHz.");
  return JSON.stringify(fixture.view);
}
const meta = {
  title: "Settings/Equalization",
  component: EqualizerEditor,
  args: {
    scope: "explorer",
    disabled: false,
    read: async () => JSON.stringify(fixtures[0]!.document),
    inspect,
    commit: () => {},
  },
  parameters: {
    docs: {
      description: {
        component:
          "One shared editor: parametric and graphic modes, retained independent channels and real Aède coefficient-response fixtures. Recorded configurations only; native inspection is required for arbitrary edits.",
      },
    },
  },
} satisfies Meta<typeof EqualizerEditor>;
export default meta;
type Story = StoryObj<typeof meta>;
export const EightBands: Story = {};
export const RetainedBands: Story = {
  args: { read: async () => JSON.stringify(fixtures[3]!.document) },
  render: (args) => {
    const [retained, setRetained] = createSignal(-4);
    return (
      <>
        <EqualizerEditor
          {...args}
          inspect={async (text, rate) => {
            const response = await inspect(text, rate);
            setRetained(JSON.parse(text).equalizer.bands[15]?.gain_db);
            return response;
          }}
        />
        <output>Retained band 16: {retained()} dB</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Equalization"));
    await userEvent.click(canvas.getByRole("button", { name: "Load current profile" }));
    const count = await canvas.findByRole("spinbutton", { name: "Bands" });
    await userEvent.clear(count);
    await userEvent.type(count, "8");
    await userEvent.tab();
    await waitFor(() =>
      expect(canvas.queryByRole("spinbutton", { name: "Band 16 Gain" })).not.toBeInTheDocument(),
    );
    await expect(canvas.getByText("Retained band 16: -4 dB")).toBeVisible();
    await userEvent.clear(count);
    await userEvent.type(count, "16");
    await userEvent.tab();
    await expect(await canvas.findByRole("spinbutton", { name: "Band 16 Gain" })).toHaveValue(-4);
  },
};
export const Graphic31: Story = {
  args: { read: async () => JSON.stringify(fixtures[4]!.document) },
};
export const Disabled: Story = { args: { disabled: true } };

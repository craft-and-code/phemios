import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { ParametricEqualizerSettings } from "../../../src/components/ParametricEqualizerSettings";
import {
  defaultEqualizerSettings,
  resizeEqualizer,
  changeEqualizerBand,
} from "../../../src/library/parametric-equalizer";
const meta = {
  title: "Settings/ParametricEqualizer",
  component: ParametricEqualizerSettings,
  args: { value: defaultEqualizerSettings(), disabled: false, onChange: () => {} },
  parameters: {
    docs: {
      description: {
        component:
          "Captured settings only: 1–32 bands, retained hidden corrections, strict values and native shared Rust processing.",
      },
    },
  },
} satisfies Meta<typeof ParametricEqualizerSettings>;
export default meta;
type Story = StoryObj<typeof meta>;
export const EightBands: Story = {
  render: (args) => {
    const [value, setValue] = createSignal(args.value);
    return <ParametricEqualizerSettings {...args} value={value()} onChange={setValue} />;
  },
};
export const RetainedBands: Story = {
  args: {
    value: {
      ...changeEqualizerBand(resizeEqualizer(defaultEqualizerSettings(), 16), 15, { gain_db: -4 }),
      enabled: true,
    },
  },
  render: (args) => {
    const [value, setValue] = createSignal(args.value);
    return (
      <>
        <ParametricEqualizerSettings {...args} value={value()} onChange={setValue} />
        <output>Retained band 16: {value().bands[15]?.gain_db} dB</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Nombre de bandes" }), "8");
    await expect(canvas.queryByRole("group", { name: "Bande 16" })).not.toBeInTheDocument();
    await expect(canvas.getByText("Retained band 16: -4 dB")).toBeVisible();
    await userEvent.selectOptions(canvas.getByRole("combobox", { name: "Nombre de bandes" }), "16");
    await expect(canvas.getByRole("spinbutton", { name: "Gain de la bande 16 (dB)" })).toHaveValue(
      -4,
    );
  },
};
export const Disabled: Story = { args: { disabled: true } };

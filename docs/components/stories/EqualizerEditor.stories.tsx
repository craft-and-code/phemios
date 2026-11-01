import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createMemo, createSignal } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { EqualizerEditor } from "../../../packages/ui/EqualizerEditor";
import settingsStyles from "../../../src/styles/settings.css?raw";
import fixtures from "../fixtures/equalizer-views.json";
import point from "../fixtures/equalizer-point.json";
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

export const ImmediatelyAvailable: Story = {
  args: {
    initiallyOpen: true,
    operate: async () => {
      throw Error("This read-only story does not apply DSP or access the network.");
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(await c.findByRole("spinbutton", { name: "Bands" })).toBeVisible();
    await expect(c.getByText("Search AutoEq profiles", { exact: true })).toBeVisible();
    await expect(c.getByText("Import AutoEq parametric text", { exact: true })).toBeVisible();
    await expect(c.getByRole("combobox", { name: "Display rate" })).toHaveProperty(
      "tagName",
      "BUTTON",
    );
  },
};

export const StableContextKeepsDraft: Story = {
  render: (args) => {
    const [telemetry, setTelemetry] = createSignal(0),
      [reads, setReads] = createSignal(0);
    const values = createMemo(() => ({
      scope: "same-owner",
      disabled: false,
      telemetry: telemetry(),
    }));
    return (
      <>
        <EqualizerEditor
          {...args}
          initiallyOpen
          scope={values().scope}
          disabled={values().disabled}
          read={async () => {
            setReads(reads() + 1);
            return JSON.stringify(fixtures[3]!.document);
          }}
        />
        <button onClick={() => setTelemetry(telemetry() + 1)}>Update telemetry</button>
        <output aria-label="Profile reads">{reads()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      count = await c.findByRole("spinbutton", { name: "Bands" });
    await waitFor(() => expect(count).toBeEnabled());
    await userEvent.clear(count);
    await userEvent.type(count, "8");
    await userEvent.tab();
    await expect(await c.findByText("Unapplied changes")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Update telemetry" }));
    await expect(c.getByRole("status", { name: "Profile reads" })).toHaveTextContent("1");
    await expect(c.getByRole("spinbutton", { name: "Bands" })).toHaveValue(8);
    await expect(c.getByText("Unapplied changes")).toBeVisible();
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const SettingsGeometry: Story = {
  args: { initiallyOpen: true },
  render: (args) => (
    <div class="settings-page">
      <section class="settings-card">
        <EqualizerEditor {...args} />
      </section>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const rate = await c.findByRole("combobox", { name: "Display rate" });
    await c.findByRole("spinbutton", { name: "Bands" });
    const chart = c.getByRole("group", { name: "Frequency response" });
    const graph = chart.getBoundingClientRect();
    expect(graph.height).toBeGreaterThan(120);
    expect(Math.abs(graph.width / graph.height - 800 / 220)).toBeLessThan(0.05);
    for (const name of ["Load current profile", "Apply to playback"]) {
      const button = c.getByRole("button", { name }).getBoundingClientRect();
      expect(Math.abs(button.bottom - rate.getBoundingClientRect().bottom)).toBeLessThanOrEqual(1);
    }
    for (const name of ["Enabled", "Linked channels"]) {
      const input = c.getByRole("checkbox", { name });
      const indicator = input.getBoundingClientRect();
      const caption = input.parentElement!.querySelector("span")!.getBoundingClientRect();
      expect(caption.left).toBeGreaterThanOrEqual(indicator.right);
      expect(
        Math.abs((indicator.top + indicator.bottom - caption.top - caption.bottom) / 2),
      ).toBeLessThanOrEqual(1);
    }
    canvasElement.dataset.uiChecked = "passed";
  },
};

/** Golden native edit reply: the browser only forwards pointer/key intent. */
export const InteractiveCurve: Story = {
  args: {
    initiallyOpen: true,
    read: async () => JSON.stringify(point.document),
    inspect: async () => JSON.stringify(point.view),
    operate: async (_text, request) => {
      expect(JSON.parse(request)).toEqual(point.request);
      return JSON.stringify(point.reply);
    },
  },
  render: (args) => (
    <div class="settings-page">
      <section class="settings-card">
        <EqualizerEditor {...args} />
      </section>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const handle = await c.findByRole("button", { name: /^Band 6: 1000 Hz, 3 dB/ });
    await waitFor(() => expect(handle).toHaveAttribute("aria-disabled", "false"));
    handle.focus();
    await userEvent.keyboard("{ArrowUp}");
    await expect(await c.findByRole("spinbutton", { name: "Band 6 Gain" })).toHaveValue(
      point.reply.profile.equalizer.bands[5]!.gain_db,
    );
    await expect(c.getByText("Unapplied changes")).toBeVisible();
    await expect(c.getByRole("button", { name: "Apply to playback" })).toBeEnabled();
    canvasElement.dataset.uiChecked = "passed";
  },
};

/** Load the actual host reset last, as in the App entry point. */
export const SettingsStylesLoadedLast: Story = {
  ...SettingsGeometry,
  render: (args) => (
    <div class="settings-page">
      <section class="settings-card">
        <EqualizerEditor {...args} />
      </section>
      <style>{settingsStyles}</style>
    </div>
  ),
};

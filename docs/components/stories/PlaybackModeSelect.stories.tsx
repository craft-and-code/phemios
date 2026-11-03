import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { PlaybackModeSelect } from "../../../src/components/PlaybackModeSelect";
import { t } from "../../../src/i18n";
const meta = {
  title: "Controls/PlaybackModeSelect",
  component: PlaybackModeSelect,
  args: { policy: "dsp", busy: false, web: false, cd: false, hq: false, onChange: () => {} },
  render: (args) => {
    const [policy, setPolicy] = createSignal(args.policy);
    return <PlaybackModeSelect {...args} policy={policy()} onChange={setPolicy} />;
  },
} satisfies Meta<typeof PlaybackModeSelect>;
export default meta;
type Story = StoryObj<typeof meta>;
const selectPlain: NonNullable<Story["play"]> = async ({ canvasElement }) => {
  const trigger = within(canvasElement).getByRole("combobox", { name: t("Mode de lecture") });
  expect(trigger).toBeEnabled();
  await userEvent.click(trigger);
  await userEvent.click(within(document.body).getByRole("option", { name: t("Sans DSP") }));
  expect(trigger).toHaveTextContent(t("Sans DSP"));
};
export const Offline: Story = { play: selectPlain };
export const Web: Story = { args: { web: true }, play: selectPlain };
export const ConnectedHq: Story = {
  args: { hq: true, hqAvailable: true },
  render: (args) => {
    const [mode, setMode] = createSignal("hqplayer");
    return (
      <PlaybackModeSelect {...args} hq={mode() === "hqplayer"} policy={mode()} onChange={setMode} />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const trigger = c.getByRole("combobox", { name: t("Mode de lecture") });
    expect(trigger).toBeEnabled();
    await userEvent.click(trigger);
    await userEvent.click(
      within(document.body).getByRole("option", { name: t("DSP · normalisation album") }),
    );
    expect(trigger).toHaveTextContent(t("DSP · normalisation album"));
    await userEvent.click(trigger);
    await userEvent.click(
      within(document.body).getByRole("option", { name: t("Traitement HQPlayer") }),
    );
    expect(trigger).toHaveTextContent(t("Traitement HQPlayer"));
  },
};
export const ConfigureHq: Story = {
  render: (args) => {
    const [setup, setSetup] = createSignal(false);
    return (
      <>
        <PlaybackModeSelect {...args} onSetupHq={() => setSetup(true)} />
        <Show when={setup()}>
          <output>Open audio preferences</output>
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("combobox", { name: t("Mode de lecture") }));
    await userEvent.click(
      within(document.body).getByRole("option", { name: t("HQPlayer · configurer la connexion") }),
    );
    expect(c.getByRole("status")).toHaveTextContent("Open audio preferences");
  },
};

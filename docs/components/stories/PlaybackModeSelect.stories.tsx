import { createSignal, Show, onCleanup } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { PlayerAudioSettings } from "../../../src/components/PlayerAudioSettings";
import { PlaybackNormalizationSelect } from "../../../src/components/PlaybackNormalizationSelect";
import type { DspSettings } from "../../../src/library/audio-preferences";
import { PlaybackModeSelect } from "../../../src/components/PlaybackModeSelect";
import { t } from "../../../src/i18n";
const meta = {
  title: "Controls/PlaybackModeSelect",
  component: PlaybackModeSelect,
  args: { policy: "dsp", busy: false, cd: false, hq: false, onChange: () => {} },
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
  canvasElement.dataset.plainModeChecked = "passed";
};
export const Offline: Story = { play: selectPlain };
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
    await userEvent.click(within(document.body).getByRole("option", { name: t("DSP") }));
    expect(trigger).toHaveTextContent(t("DSP"));
    await userEvent.click(trigger);
    await userEvent.click(
      within(document.body).getByRole("option", { name: t("Traitement HQPlayer") }),
    );
    expect(trigger).toHaveTextContent(t("Traitement HQPlayer"));
    canvasElement.dataset.hqModeChecked = "passed";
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
    expect(
      within(document.body).getByRole("option", { name: t("HQPlayer · non connecté") }),
    ).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(
      within(document.body).getByRole("option", { name: t("HQPlayer · non connecté") }),
    );
    expect(c.queryByRole("status")).toBeNull();
    await userEvent.keyboard("{Escape}");
    await userEvent.click(c.getByRole("button", { name: t("Configurer HQPlayer") }));
    expect(c.getByRole("status")).toHaveTextContent("Open audio preferences");
    canvasElement.dataset.hqSetupChecked = "passed";
  },
};

export const DspNormalization: Story = {
  render: (args) => {
    const [policy, setPolicy] = createSignal("without-effects");
    const [normalize, setNormalize] = createSignal<DspSettings["normalize"]>("track");
    return (
      <div
        class="audio-settings-panel"
        style={{
          position: "relative",
          bottom: "auto",
          right: "auto",
          margin: "24px",
          width: "360px",
        }}
      >
        <PlaybackModeSelect {...args} policy={policy()} onChange={setPolicy} />
        <Show when={policy() === "dsp"}>
          <PlaybackNormalizationSelect
            value={normalize()}
            disabled={false}
            onChange={setNormalize}
          />
        </Show>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const mode = c.getByRole("combobox", { name: t("Mode de lecture") });
    await userEvent.click(mode);
    await userEvent.click(within(document.body).getByRole("option", { name: t("DSP") }));
    const normalization = c.getByRole("combobox", { name: t("Normalisation") });
    expect(normalization).toHaveTextContent(t("Par piste"));
    await userEvent.click(normalization);
    await userEvent.click(within(document.body).getByRole("option", { name: t("Par album") }));
    expect(normalization).toHaveTextContent(t("Par album"));
    expect(mode).toHaveTextContent(t("DSP"));
    await userEvent.click(normalization);
    await userEvent.click(within(document.body).getByRole("option", { name: t("Désactivée") }));
    expect(normalization).toHaveTextContent(t("Désactivée"));
    expect(mode).toHaveTextContent(t("DSP"));
    canvasElement.dataset.normalizationChecked = "passed";
  },
};

export const DisconnectedHqSelection: Story = {
  args: { hq: true, hqAvailable: false },
  render: (args) => {
    const [available, setAvailable] = createSignal(false);
    return (
      <>
        <PlaybackModeSelect
          {...args}
          hqAvailable={available()}
          onSetupHq={() => setAvailable(true)}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const trigger = c.getByRole("combobox", { name: t("Mode de lecture") });
    expect(trigger).toHaveTextContent(t("HQPlayer · non connecté"));
    await userEvent.click(trigger);
    expect(
      within(document.body).getByRole("option", { name: t("HQPlayer · non connecté") }),
    ).toHaveAttribute("aria-disabled", "true");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(c.getByRole("button", { name: t("Configurer HQPlayer") }));
    expect(trigger).toHaveTextContent(t("Traitement HQPlayer"));
    canvasElement.dataset.hqReconnectChecked = "passed";
  },
};

export const AudioCd: Story = {
  args: { cd: true },
  play: async ({ canvasElement }) => {
    const context = { canvasElement };
    await selectPlain(context as Parameters<typeof selectPlain>[0]);
    const trigger = within(canvasElement).getByRole("combobox", { name: t("Mode de lecture") });
    await userEvent.click(trigger);
    await userEvent.click(within(document.body).getByRole("option", { name: t("DSP") }));
    expect(trigger).toHaveTextContent(t("DSP"));
    await userEvent.click(trigger);
    for (const name of [
      t("PCM entier · DAC USB exclusif"),
      t("DSD via DoP · DAC compatible requis"),
    ]) {
      expect(within(document.body).getByRole("option", { name })).toHaveAttribute(
        "aria-disabled",
        "true",
      );
    }
    await userEvent.keyboard("{Escape}");
    canvasElement.dataset.cdModeChecked = "passed";
  },
};

/** Real footer disclosure: mouse selection survives pending changes and conditional normalization. */
export const FooterModes: Story = {
  render: (args) => {
    const [policy, setPolicy] = createSignal("dsp"),
      [applying, setApplying] = createSignal(false);
    return (
      <div style={{ height: "700px", position: "relative" }}>
        <div
          class="player-bar"
          style={{
            position: "absolute",
            inset: "auto 0 0",
            display: "flex",
            "justify-content": "flex-end",
          }}
        >
          <PlayerAudioSettings>
            <p>Lecture de la bibliothèque</p>
            <PlaybackModeSelect
              {...args}
              policy={policy()}
              busy={applying()}
              onChange={(value) => {
                setApplying(true);
                queueMicrotask(() => {
                  setPolicy(value);
                  setApplying(false);
                });
              }}
            />
            <Show when={policy() === "dsp"}>
              <PlaybackNormalizationSelect
                value="album"
                disabled={applying()}
                onChange={() => {}}
              />
            </Show>
          </PlayerAudioSettings>
        </div>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    if (window.innerWidth <= 780) return;
    await userEvent.click(c.getByLabelText(t("Réglages audio")));
    const mode = c.getByRole("combobox", { name: t("Mode de lecture") });
    await waitFor(() => expect(mode).toBeVisible());
    for (const label of [t("Sans DSP"), t("DSP"), t("Sans DSP")]) {
      await userEvent.click(mode);
      const option = within(document.body).getByRole("option", { name: label });
      expect(option).toBeVisible();
      await userEvent.click(option);
      await waitFor(() => expect(mode).toHaveTextContent(label));
      expect(mode).toBeEnabled();
    }
    expect(c.queryByRole("combobox", { name: t("Normalisation") })).toBeNull();
    canvasElement.dataset.footerModesChecked = "passed";
  },
};

/** Native playback snapshots change while the source admission stays constant. */
export const PlayingSnapshotUpdates: Story = {
  render: (args) => {
    const [snapshot, setSnapshot] = createSignal({ source: "aede", position: 0 }),
      [policy, setPolicy] = createSignal("dsp");
    const timer = setInterval(() => setSnapshot((s) => ({ ...s, position: s.position + 1 })), 30);
    onCleanup(() => clearInterval(timer));
    return (
      <>
        <output aria-label="Playback snapshot">{snapshot().position}</output>
        <PlaybackModeSelect
          {...args}
          cd={snapshot().source === "cd"}
          policy={policy()}
          onChange={setPolicy}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const mouse = userEvent.setup();
    const c = within(canvasElement),
      mode = c.getByRole("combobox", { name: t("Mode de lecture") });
    await mouse.click(mode);
    const option = within(document.body).getByRole("option", { name: t("Sans DSP") });
    await mouse.pointer({ keys: "[MouseLeft>]", target: option });
    const snapshot = c.getByLabelText("Playback snapshot"),
      before = snapshot.textContent;
    await waitFor(() => expect(snapshot.textContent).not.toBe(before));
    expect(option.isConnected).toBe(true);
    await mouse.pointer({ keys: "[/MouseLeft]", target: option });
    expect(mode).toHaveTextContent(t("Sans DSP"));
    canvasElement.dataset.playingSnapshotChecked = "passed";
  },
};

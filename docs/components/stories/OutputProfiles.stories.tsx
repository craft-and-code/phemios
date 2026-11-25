import { ReceiverActions, ReceiverButton } from "../../../src/components/ReceiverDialog";
import { Show, createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, fireEvent, within, waitFor } from "storybook/test";
import { PlayerAudioSettings } from "../../../src/components/PlayerAudioSettings";
import { OutputProfilesView } from "../../../src/components/OutputProfilesView";
import { DeviceVolumeView } from "../../../src/components/DeviceVolumeView";
import { ConvolutionImportView } from "../../../src/components/ConvolutionImportView";
import { outputProfilesFixture } from "./output-profiles-fixture";
import "../../../src/components/OutputProfiles.css";
const meta = {
  title: "Settings/ListeningProfiles",
  parameters: { layout: "padded" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function Controls(props: { original?: boolean; unsupported?: boolean } = {}) {
  const model = outputProfilesFixture(),
    [volume, setVolume] = createSignal(0.4),
    [loaded, setLoaded] = createSignal(false);
  return (
    <section class="settings-card" style={{ "max-width": "620px" }}>
      <h2>Sortie audio · Interface USB</h2>
      <OutputProfilesView model={model} disabled={false} />
      <DeviceVolumeView
        snapshot={
          props.unsupported
            ? { device: "coreaudio:fixture", level: null }
            : { device: "coreaudio:fixture", level: { scalar: volume(), decibels: null } }
        }
        error=""
        disabled={props.original ?? false}
        onChange={setVolume}
      />
      <ConvolutionImportView
        disabled={props.original ?? false}
        impulse={
          loaded()
            ? { sample_rate: 48000, channels: 2, frames: 4096, name: "Correction-enceintes.flac" }
            : null
        }
        onImport={() => setLoaded(true)}
        onRemove={() => setLoaded(false)}
      />
    </section>
  );
}
export const Manage: Story = {
  render: () => <Controls />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Enregistrer les modifications" }));
    expect(c.queryByText(/· Modifié/)).not.toBeInTheDocument();
    await userEvent.type(
      c.getByRole("textbox", { name: "Nom du nouveau profil" }),
      "Enceintes du salon",
    );
    await userEvent.click(c.getByRole("button", { name: "Enregistrer sous…" }));
    expect(c.getByText("Enceintes du salon", { selector: "p" })).toBeVisible();
    await userEvent.click(
      c.getByRole("checkbox", { name: "Rappeler ce profil pour cette sortie" }),
    );
    expect(c.getByRole("checkbox", { name: "Rappeler ce profil pour cette sortie" })).toBeChecked();
    const range = c.getByRole("slider", { name: /Niveau du périphérique/ });
    fireEvent.input(range, { target: { value: "41" } });
    expect(c.getByText("41 %")).toBeVisible();
    await userEvent.click(c.getByText("Filtre de convolution WAV ou FLAC"));
    await userEvent.click(c.getByRole("button", { name: "Importer un filtre de convolution…" }));
    expect(c.getByText("Correction-enceintes.flac")).toBeVisible();
    expect(c.getByText(/4096 coefficients/)).toBeVisible();
    await waitFor(() => {
      const limit = canvasElement.getBoundingClientRect().right;
      for (const item of canvasElement.querySelectorAll("input,button"))
        expect(item.getBoundingClientRect().right).toBeLessThanOrEqual(limit + 1);
    });
    canvasElement.dataset.listeningProfilesChecked = "passed";
  },
};
export const OriginalOutput: Story = {
  render: () => <Controls original />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("slider", { name: /Niveau du périphérique/ })).toBeDisabled();
    await userEvent.click(c.getByText("Filtre de convolution WAV ou FLAC"));
    expect(c.getByRole("button", { name: "Importer un filtre de convolution…" })).toBeDisabled();
    canvasElement.dataset.listeningProfilesChecked = "passed";
  },
};
export const UnsupportedVolume: Story = {
  render: () => <Controls unsupported />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Cette sortie ne propose pas de volume pilotable.")).toBeVisible();
    expect(c.queryByRole("slider")).not.toBeInTheDocument();
    canvasElement.dataset.listeningProfilesChecked = "passed";
  },
};

function FooterControls() {
  const [open, setOpen] = createSignal(false),
    model = outputProfilesFixture();
  return (
    <div
      style={{ height: "720px", display: "flex", "align-items": "end", "justify-content": "end" }}
    >
      <PlayerAudioSettings onOpenChange={setOpen}>
        <Show when={open()}>
          <ReceiverActions
            airplay={
              <span class="presentation-control">
                <ReceiverButton receiver="AirPlay" withLabel onOpen={() => {}} />
              </span>
            }
            chromecast={<ReceiverButton receiver="Chromecast" withLabel onOpen={() => {}} />}
          />
          <OutputProfilesView model={model} disabled={false} compact />
        </Show>
      </PlayerAudioSettings>
    </div>
  );
}
export const Footer: Story = {
  render: () => <FooterControls />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    if (window.innerWidth <= 780) {
      expect(c.getByLabelText("Réglages audio")).not.toBeVisible();
      canvasElement.dataset.listeningProfilesChecked = "passed";
      return;
    }
    await userEvent.click(c.getByLabelText("Réglages audio"));
    await waitFor(() => expect(c.getByRole("combobox", { name: "Profil d’écoute" })).toBeVisible());
    expect(c.queryByRole("group", { name: "Volume du périphérique" })).not.toBeInTheDocument();
    const air = c.getByRole("button", { name: "AirPlay" }),
      cast = c.getByRole("button", { name: "Chromecast" });
    const a = air.getBoundingClientRect(),
      b = cast.getBoundingClientRect();
    expect(a.right).toBeLessThan(b.left);
    expect(Math.abs(a.top - b.top)).toBeLessThan(1);
    expect(Math.abs(a.width - b.width)).toBeLessThan(1);
    expect(Math.abs(a.height - b.height)).toBeLessThan(1);
    air.focus();
    await userEvent.tab();
    expect(cast).toHaveFocus();
    const panel = canvasElement.querySelector(".audio-settings-panel")!.getBoundingClientRect();
    expect(panel.top).toBeGreaterThanOrEqual(0);
    expect(panel.right).toBeLessThanOrEqual(window.innerWidth);
    await userEvent.click(c.getByRole("button", { name: "Fermer les réglages audio" }));
    await waitFor(() => expect(c.queryByRole("slider")).not.toBeInTheDocument());
    canvasElement.dataset.listeningProfilesChecked = "passed";
  },
};

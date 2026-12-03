import { createSignal, onCleanup } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { DspDiagnosticView } from "../../../src/components/DspDiagnosticView";
import { AudioChainStatusView } from "../../../src/components/AudioChainStatus";
import { PlayerAudioSettings } from "../../../src/components/PlayerAudioSettings";
import { ChoiceSelect } from "../../../src/components/ChoiceSelect";
import {
  chainLabel,
  type AudioObservation,
  type ChainBenchmark,
} from "../../../src/library/audio-chain";
import { observationFixture } from "../../../src/library/audio-chain-test-fixtures";
import { createAudioChainObserver } from "../../../src/library/audio-chain-observer";
import { softwareChainFixture } from "../../../src/library/dsp-diagnostic-test-fixtures";
import { Icon } from "../../../src/components/Icon";
function Example(props: {
  scenario: "active" | "neutral" | "dop" | "integer" | "unknown" | "hq" | "paused" | "network";
  popup?: boolean;
  fullChain?: boolean;
}) {
  const o = observationFixture();
  if (props.scenario === "network") {
    o.chain = {
      ...o.chain!,
      route: "network",
      destination: "network",
      scope: "prepared_pcm",
      occurrence: 1,
      bytesSent: 12582912,
      renderedFrames: 96000,
      health: null,
      consumedFrames: null,
    };
  }
  if (props.scenario === "neutral") o.chain!.effects = [];
  if (props.scenario === "paused") {
    o.state = "paused";
    o.chain!.state = "paused";
    o.chain!.live = false;
    o.chain!.health = null;
    o.chain!.consumedFrames = null;
  }
  if (props.scenario === "dop" || props.scenario === "integer") {
    o.chain!.route = props.scenario;
    o.chain!.policy = props.scenario === "dop" ? "dop" : "bit-perfect";
    o.chain!.effects = [];
    o.chain!.precision = null;
    o.chain!.diagnostics = null;
    o.chain!.health = null;
    o.chain!.input = props.scenario === "dop" ? null : { rate: 96000, channels: 2, bits: 24 };
    o.chain!.output = { rate: props.scenario === "dop" ? 176400 : 96000, channels: 2, bits: 24 };
  }
  if (props.scenario === "unknown" || props.scenario === "hq") {
    o.chain = null;
    o.state = props.scenario === "hq" ? "external" : "unknown";
    o.reason =
      props.scenario === "hq"
        ? "Traitement confié à HQPlayer."
        : "Le récepteur réseau ne fournit pas de télémétrie DSP pour cette session.";
  }
  const [selected, setSelected] = createSignal("30"),
    [running, setRunning] = createSignal(false);
  const result: ChainBenchmark = {
    version: 1,
    chainId: o.chain?.id ?? "fixture",
    scope: "synthetic_observed_profile",
    signal: "997hz_0.01_peak",
    stages: [
      {
        stage: "chain",
        setupMs: 2.34,
        processingMs: 4.56,
        maximumBlockMs: 0.21,
        medianBlockMs: 0.08,
        p95BlockMs: 0.14,
        p99BlockMs: 0.19,
        finishMs: 0.8,
        blocks: 47,
        inputFrames: 12000,
        outputFrames: 12000,
        audioMs: 125,
        inputBufferBytes: 12288,
      },
      {
        stage: "equalizer",
        setupMs: 0.13,
        processingMs: 0.6,
        maximumBlockMs: 0.01,
        medianBlockMs: 0.005,
        p95BlockMs: 0.008,
        p99BlockMs: 0.009,
        finishMs: 0.01,
        blocks: 47,
        inputFrames: 12000,
        outputFrames: 12000,
        audioMs: 125,
        inputBufferBytes: 12288,
      },
    ],
  };
  if (props.fullChain) result.softwareChain = softwareChainFixture;
  return props.popup ? (
    <div style={{ height: "440px", position: "relative" }}>
      <div
        class="player-bar"
        style={{
          position: "absolute",
          inset: "auto 0 0",
          display: "flex",
          "justify-content": "flex-end",
        }}
      >
        <PlayerAudioSettings
          disabled
          status={() => <AudioChainStatusView observation={o} compact />}
        />
      </div>
    </div>
  ) : (
    <section
      class="page result-page doctor-page doctor-report"
      style={{ height: "auto", overflow: "visible" }}
    >
      <header class="doctor-report-heading">
        <a class="back" href="#/doctor">
          <Icon name="back" />
          Retour au diagnostic
        </a>
        <h1 class="page-title">DSP et chaîne audio</h1>
      </header>
      <DspDiagnosticView
        observation={o}
        benchmark={props.scenario === "paused" ? result : null}
        actions={
          <button class="phemios-button phemios-button-secondary" type="button">
            Copier le rapport
          </button>
        }
        advanced={
          <div class="dsp-advanced">
            <p class="muted">
              Observer le flux en cours sans le modifier. Les mesures absentes restent
              indisponibles.
            </p>
            <div class="dsp-advanced-actions">
              <ChoiceSelect
                value={selected()}
                onChange={setSelected}
                label="Durée d’observation"
                options={[
                  { value: "30", label: "30 secondes" },
                  { value: "300", label: "5 minutes" },
                ]}
                disabled={running()}
              />
              <button
                class="phemios-button phemios-button-secondary"
                type="button"
                disabled={!o.chain?.live || o.chain.route === "network" || o.state !== "playing"}
                onClick={() => setRunning(!running())}
              >
                {running() ? "Arrêter l’observation" : "Observer le flux"}
              </button>
            </div>
            {running() && <progress value={5} max={30} aria-label="Observation en cours" />}
            <p class="muted">
              Banc silencieux disponible pendant une pause, à partir du dernier profil PCM
              réellement utilisé.
            </p>
          </div>
        }
      />
    </section>
  );
}
const meta = {
  title: "Diagnostic/DspChain",
  component: Example,
  args: { scenario: "active" },
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Active: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("DSP 64 bits · actif")).toBeVisible();
    expect(c.getByText("Virgule flottante 64 bits")).toBeVisible();
    expect(c.getAllByText(/96 kHz/).length).toBeGreaterThan(1);
    await userEvent.click(c.getByRole("combobox", { name: "Durée d’observation" }));
    await userEvent.click(within(document.body).getByRole("option", { name: "5 minutes" }));
    expect(c.getByRole("combobox")).toHaveTextContent("5 minutes");
    await userEvent.click(c.getByRole("button", { name: "Observer le flux" }));
    expect(c.getByRole("progressbar")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Arrêter l’observation" }));
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.dspChecked = "passed";
  },
};
export const Neutral: Story = { args: { scenario: "neutral" } };
export const Dop: Story = { args: { scenario: "dop" } };
export const Integer: Story = { args: { scenario: "integer" } };
export const Unknown: Story = { args: { scenario: "unknown" } };
export const HqPlayer: Story = { args: { scenario: "hq" } };
export const ProfileBench: Story = {
  args: { scenario: "paused" },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Banc synthétique du profil global observé")).toBeVisible();
    expect(c.getByRole("table")).toBeVisible();
    expect(c.getByText("Dernier flux observé · sortie fermée")).toBeVisible();
    const reserve = c.getByText("Réserve audio").closest("div")!;
    expect(reserve).toHaveTextContent("Non disponible");
    expect(canvasElement.querySelector(".audio-chain-status")).toHaveAttribute(
      "data-observed",
      "false",
    );
    canvasElement.dataset.dspChecked = "passed";
  },
};
export const Popup: Story = {
  args: { scenario: "active", popup: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const trigger = c.getByLabelText("Réglages audio");
    await userEvent.click(trigger);
    expect(c.getByText("DSP 64 bits · actif")).toBeVisible();
    expect(c.getByRole("link", { name: "DSP et chaîne audio" })).toHaveAttribute(
      "href",
      "#/doctor/dsp",
    );
    const panel = canvasElement.querySelector(".audio-settings-panel")!.getBoundingClientRect();
    expect(panel.left).toBeGreaterThanOrEqual(0);
    expect(panel.right).toBeLessThanOrEqual(window.innerWidth + 1);
    await userEvent.click(c.getByRole("button", { name: "Fermer les réglages audio" }));
    await waitFor(() => expect(c.queryByText("DSP 64 bits · actif")).toBeNull());
    expect(trigger).toHaveFocus();
    canvasElement.dataset.dspChecked = "passed";
  },
};
/** The actual shared observer/disclosure verifies lazy polling and teardown in a browser. */
export const LazyObserver: Story = {
  render: () => {
    const [calls, setCalls] = createSignal(0),
      o: AudioObservation = observationFixture();
    const observer = createAudioChainObserver({
      owner: () => true,
      route: () => "local",
      read: async () => {
        setCalls((n) => n + 1);
        return { status: "playing", audio_chain: o.chain };
      },
    });
    const Evidence = () => {
      onCleanup(observer.watch());
      return <AudioChainStatusView observation={observer.observation()} compact />;
    };
    return (
      <div style={{ height: "440px" }}>
        <output aria-label="Lectures natives">{calls()}</output>
        <div
          class="player-bar"
          style={{
            position: "relative",
            display: "flex",
            "justify-content": "flex-end",
            "margin-top": "300px",
          }}
        >
          <PlayerAudioSettings disabled status={() => <Evidence />} />
        </div>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByLabelText("Lectures natives")).toHaveTextContent("0");
    await userEvent.click(c.getByLabelText("Réglages audio"));
    await waitFor(() => expect(c.getByText(chainLabel(observationFixture()))).toBeVisible());
    expect(c.getByLabelText("Lectures natives")).toHaveTextContent("1");
    await userEvent.click(c.getByRole("button", { name: "Fermer les réglages audio" }));
    await waitFor(() => expect(c.queryByText(chainLabel(observationFixture()))).toBeNull());
    canvasElement.dataset.dspChecked = "passed";
  },
};
export const PausedPopup: Story = {
  args: { scenario: "paused", popup: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByLabelText("Réglages audio"));
    expect(c.getByText("Dernier flux observé · sortie fermée")).toBeVisible();
    expect(canvasElement.querySelector(".audio-chain-status")).toHaveAttribute(
      "data-observed",
      "false",
    );
    expect(c.getByRole("link", { name: "DSP et chaîne audio" })).toHaveAttribute(
      "href",
      "#/doctor/dsp",
    );
    const panel = canvasElement.querySelector(".audio-settings-panel")!.getBoundingClientRect();
    expect(panel.left).toBeGreaterThanOrEqual(0);
    expect(panel.right).toBeLessThanOrEqual(innerWidth + 1);
    await userEvent.click(c.getByRole("button", { name: "Fermer les réglages audio" }));
    await waitFor(() => expect(c.queryByText("Dernier flux observé · sortie fermée")).toBeNull());
    canvasElement.dataset.dspChecked = "passed";
  },
};

export const FullSoftwareChain: Story = {
  args: { fullChain: true, scenario: "paused" },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("heading", { name: "Chaîne logicielle complète" })).toBeVisible();
    expect(c.getByText(/I32 · 96.*Hz · 6 canaux/)).toBeVisible();
    const table = c.getByRole("region", { name: "Mesures du profil DSP" });
    table.focus();
    expect(table).toHaveFocus();
    const bounds = canvasElement.getBoundingClientRect();
    expect(table.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right + 1);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
  },
};

export const ObservedNetwork: Story = {
  args: { scenario: "network" },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(
      c.getByText("Flux confirmé par le récepteur · sortie physique non mesurée"),
    ).toBeVisible();
    expect(
      c.getByText(
        "Mesures de préparation du flux transmis ; traitements du récepteur non mesurés.",
      ),
    ).toBeVisible();
    expect(c.getByText("Octets envoyés (plages répétées incluses)")).toBeVisible();
    expect(c.getByRole("button", { name: "Observer le flux" })).toBeDisabled();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    const card = canvasElement.querySelector(".dsp-chain-summary")!.getBoundingClientRect();
    for (const cell of canvasElement.querySelectorAll(".dsp-chain-summary dd")) {
      const b = cell.getBoundingClientRect();
      expect(b.left).toBeGreaterThanOrEqual(card.left);
      expect(b.right).toBeLessThanOrEqual(card.right + 1);
    }
    canvasElement.dataset.dspChecked = "passed";
  },
};

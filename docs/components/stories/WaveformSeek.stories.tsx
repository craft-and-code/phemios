import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { WaveformSeekView } from "../../../src/components/WaveformSeekView";
import { PlayerTransport } from "../../../src/components/PlayerTransport";
import { PlayButton } from "../../../packages/ui/PlayButton";
import { idlePlayback } from "../../../src/library/playback-state";
import { createWaveformPresentation } from "../../../src/library/waveform-presentation";
import { waveformPath } from "../../../src/library/waveform";
const waveform = {
  reference: "track:fictional-restored",
  sample_rate: 8000,
  duration_ms: 240000,
  bucket_frames: 30000,
  peaks: Array.from({ length: 64 }, (_, i) => 0.15 + ((i * 7) % 11) / 15),
};
const state = {
  ...idlePlayback,
  reference: waveform.reference,
  position_ms: 75000,
  duration_ms: 240000,
};
const meta = {
  title: "Media/WaveformSeek",
  component: WaveformSeekView,
  args: {
    state,
    path: waveformPath(waveform),
    duration: waveform.duration_ms,
    position: state.position_ms,
    busy: false,
    loading: false,
    error: "",
    title: undefined,
    onPreview: () => {},
    onSeek: () => {},
    onClearPreview: () => {},
  },
  render: (args) => {
    const [current, setCurrent] = createSignal(args.state),
      [starts, setStarts] = createSignal(0);
    const view = createWaveformPresentation(current, () => ({
      reference: waveform.reference,
      waveform,
    }));
    return (
      <>
        <footer class="player-bar">
          <div class="now-playing">
            <span>
              <strong>Un titre restauré</strong>
              <small>Ensemble Horizon</small>
            </span>
          </div>
          <PlayerTransport
            controls={
              <PlayButton
                class="play-button"
                state="play"
                label="Lire le titre restauré"
                onClick={() => {
                  setStarts((n) => n + 1);
                  setCurrent((s) => ({ ...s, status: "playing" }));
                }}
              />
            }
            timeline={
              <div class="playback-progress">
                <small>1:15</small>
                <WaveformSeekView
                  {...args}
                  state={current()}
                  path={view().path}
                  position={current().position_ms}
                  onPreview={(position) => setCurrent((s) => ({ ...s, position_ms: position }))}
                />
                <small>4:00</small>
              </div>
            }
          />
          <span class="muted">Prêt à reprendre</span>
        </footer>
        <div class="component-controls">
          <button onClick={() => setCurrent(idlePlayback)}>Vider le lecteur</button>
          <button onClick={() => setCurrent(args.state)}>Restaurer le titre</button>
          <output aria-label="Demandes de lecture">{starts()}</output>
        </div>
      </>
    );
  },
} satisfies Meta<typeof WaveformSeekView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Restored: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const cursor = () => canvasElement.querySelector(".waveform-cursor")!;
    const envelope = () => canvasElement.querySelector(".waveform-envelope")!;
    const path = envelope().getAttribute("d");
    expect(getComputedStyle(canvasElement.querySelector(".waveform-played")!).stroke).toBe(
      getComputedStyle(envelope()).stroke,
    );
    expect(getComputedStyle(cursor()).stroke).toBe(getComputedStyle(envelope()).stroke);
    expect(path).not.toBe("");
    expect(cursor()).toHaveAttribute("visibility", "visible");
    expect(Number(cursor().getAttribute("x1"))).toBe(312.5);
    expect(c.getByRole("slider", { name: "Position de lecture" })).toBeEnabled();
    expect(c.getByLabelText("Demandes de lecture")).toHaveTextContent("0");
    const box = cursor().getBoundingClientRect();
    const area = canvasElement.querySelector(".waveform-seek")!.getBoundingClientRect();
    expect(Math.abs(box.left - (area.left + area.width * 0.3125))).toBeLessThan(1);
    await userEvent.click(c.getByRole("button", { name: "Lire le titre restauré" }));
    expect(envelope().getAttribute("d")).toBe(path);
    expect(c.getByRole("slider", { name: "Position de lecture" })).toBeEnabled();
    expect(Number(cursor().getAttribute("x1"))).toBe(312.5);
    expect(c.getByLabelText("Demandes de lecture")).toHaveTextContent("1");
    await userEvent.click(c.getByRole("button", { name: "Vider le lecteur" }));
    expect(envelope()).toHaveAttribute("d", "");
    expect(cursor()).toHaveAttribute("visibility", "hidden");
    await userEvent.click(c.getByRole("button", { name: "Restaurer le titre" }));
    expect(envelope().getAttribute("d")).toBe(path);
    expect(cursor()).toHaveAttribute("visibility", "visible");
    expect(c.getByLabelText("Demandes de lecture")).toHaveTextContent("1");
    canvasElement.dataset.restoredWaveformChecked = "passed";
  },
};

export const PlaybackColour: Story = {
  render: (args) => {
    const [status, setStatus] = createSignal(args.state.status);
    return (
      <>
        <WaveformSeekView
          {...args}
          state={{
            ...args.state,
            get status() {
              return status();
            },
          }}
        />
        <div class="component-controls">
          {["idle", "playing", "paused", "connecting", "ended", "error"].map((value) => (
            <button onClick={() => setStatus(value as typeof args.state.status)}>{value}</button>
          ))}
        </div>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      cursor = canvasElement.querySelector(".waveform-cursor")!,
      played = canvasElement.querySelector(".waveform-played")!,
      envelope = canvasElement.querySelector(".waveform-envelope")!;
    const bounds = canvasElement.querySelector(".waveform-seek")!.getBoundingClientRect();
    for (const status of [
      "idle",
      "playing",
      "paused",
      "connecting",
      "ended",
      "error",
      "playing",
      "idle",
    ]) {
      await userEvent.click(c.getByRole("button", { name: status }));
      const stroke = getComputedStyle(played).stroke;
      if (status === "playing") expect(stroke).not.toBe(getComputedStyle(envelope).stroke);
      else expect(stroke).toBe(getComputedStyle(envelope).stroke);
      expect(getComputedStyle(cursor).stroke).toBe(stroke);
      expect(canvasElement.querySelector(".waveform-seek")!.getBoundingClientRect().height).toBe(
        bounds.height,
      );
      expect(cursor.getAttribute("x1")).toBe("312.5");
    }
    canvasElement.dataset.waveformColourChecked = "passed";
  },
};

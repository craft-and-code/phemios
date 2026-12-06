import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { DvdPlayerBarView } from "../../../src/components/DvdPlayerBarView";
const meta = {
  title: "Sources/DvdPlayerBar",
  component: DvdPlayerBarView,
  args: {
    source: "fixture-dvd",
    media: {
      name: "Example concert",
      status: "playing",
      positionMs: 65000,
      durationMs: 120000,
      title: 1,
      titles: 2,
      chapter: 0,
      chapters: 3,
      audio: 1,
      subtitle: -1,
      audios: [],
      subtitles: [],
      error: "",
    },
    busy: false,
    error: "",
    volume: 0.5,
    unmutedVolume: 0.5,
    onPause: () => {},
    onResume: () => {},
    onStop: () => {},
    onSeek: () => {},
    onVolume: () => {},
  },
} satisfies Meta<typeof DvdPlayerBarView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playback: Story = {
  render: (args) => {
    const [playing, setPlaying] = createSignal(true),
      [volume, setVolume] = createSignal(args.volume);
    return (
      <DvdPlayerBarView
        {...args}
        media={{ ...args.media!, status: playing() ? "playing" : "paused" }}
        volume={volume()}
        onPause={() => setPlaying(false)}
        onResume={() => setPlaying(true)}
        onVolume={setVolume}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const before = c.getByRole("button", { name: "Mettre en pause" }).getBoundingClientRect();
    await userEvent.click(c.getByRole("button", { name: "Mettre en pause" }));
    const resume = c.getByRole("button", { name: "Reprendre le DVD" });
    expect(resume.getBoundingClientRect().x).toBeCloseTo(before.x, 0);
    expect(resume.getBoundingClientRect().y).toBeCloseTo(before.y, 0);
    expect(c.getByRole("slider", { name: "Position dans le DVD" })).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    await userEvent.click(resume);
    expect(c.getByRole("button", { name: "Mettre en pause" })).toBeVisible();
    expect(c.getByRole("button", { name: "Arrêter le DVD" })).toBeEnabled();
    canvasElement.dataset.dvdFooterChecked = "passed";
  },
};
export const Pending: Story = { args: { busy: true } };

export const PollingSeek: Story = {
  render: (args) => {
    const [media, setMedia] = createSignal(args.media!);
    const [seek, setSeek] = createSignal({ value: 0, calls: 0 });
    const [source, setSource] = createSignal(args.source);
    return (
      <>
        <DvdPlayerBarView
          {...args}
          media={media()}
          source={source()}
          onSeek={(value) => {
            setSeek((previous) => ({ value, calls: previous.calls + 1 }));
            setMedia((previous) => ({ ...previous, positionMs: value }));
          }}
        />
        <button
          type="button"
          onClick={() => setMedia((previous) => ({ ...previous, positionMs: 66000 }))}
        >
          Avancer l’horloge DVD
        </button>
        <button
          type="button"
          onClick={() => {
            setSource("replacement-dvd");
            setMedia((previous) => ({ ...previous, positionMs: 10000 }));
          }}
        >
          Changer le DVD
        </button>
        <output data-dvd-seek-value>{seek().value}</output>
        <output data-dvd-seek-calls>{seek().calls}</output>
      </>
    );
  },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    const range = c.getByRole("slider", { name: "Position dans le DVD" }) as HTMLInputElement;
    range.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    const target = Number(range.max) * 0.75;
    range.value = String(target);
    range.dispatchEvent(new Event("input", { bubbles: true }));
    c.getByRole("button", { name: "Avancer l’horloge DVD" }).click();
    expect(range.valueAsNumber).toBe(target);
    range.dispatchEvent(new Event("change", { bubbles: true }));
    expect(canvasElement.querySelector("[data-dvd-seek-value]")).toHaveTextContent("90000");
    expect(canvasElement.querySelector("[data-dvd-seek-calls]")).toHaveTextContent("1");
    range.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    range.value = String(Number(range.max) * 0.5);
    range.dispatchEvent(new Event("input", { bubbles: true }));
    c.getByRole("button", { name: "Changer le DVD" }).click();
    range.dispatchEvent(new Event("change", { bubbles: true }));
    expect(range.valueAsNumber).toBe(10);
    expect(canvasElement.querySelector("[data-dvd-seek-calls]")).toHaveTextContent("1");
    canvasElement.dataset.dvdPollingSeekChecked = "passed";
  },
};

/** Deferred native replies must not expose the pre-seek clock between commit and acknowledgement. */
export const DelayedSeek: Story = {
  render: (args) => {
    const [media, setMedia] = createSignal(args.media!);
    const [source, setSource] = createSignal(args.source);
    const [busy, setBusy] = createSignal(false);
    const [error, setError] = createSignal("");
    let finish: ((accepted: boolean) => void) | undefined;
    return (
      <>
        <DvdPlayerBarView
          {...args}
          media={media()}
          source={source()}
          busy={busy()}
          error={error()}
          onSeek={(value) => {
            const captured = source();
            setBusy(true);
            setError("");
            return new Promise<void>((resolve) => {
              finish = (accepted) => {
                if (source() === captured) {
                  if (accepted) setMedia((previous) => ({ ...previous, positionMs: value }));
                  else setError("Déplacement refusé par le lecteur DVD.");
                  setBusy(false);
                }
                resolve();
              };
            });
          }}
        />
        <button
          type="button"
          onClick={() =>
            setMedia((previous) => ({ ...previous, positionMs: previous.positionMs + 1000 }))
          }
        >
          Avancer l’horloge DVD
        </button>
        <button type="button" onClick={() => finish?.(true)}>
          Confirmer le déplacement
        </button>
        <button type="button" onClick={() => finish?.(false)}>
          Refuser le déplacement
        </button>
        <button
          type="button"
          onClick={() => {
            setSource("replacement-dvd");
            setMedia((previous) => ({ ...previous, positionMs: 10000 }));
            setBusy(false);
          }}
        >
          Changer le DVD
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const range = c.getByRole("slider", { name: "Position dans le DVD" }) as HTMLInputElement;
    const commit = (seconds: number) => {
      range.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      range.value = String(seconds);
      range.dispatchEvent(new Event("input", { bubbles: true }));
      range.dispatchEvent(new Event("change", { bubbles: true }));
      range.dispatchEvent(new PointerEvent("pointerup", { bubbles: true }));
    };
    commit(90);
    expect(range.valueAsNumber).toBe(90);
    expect(range).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: "Avancer l’horloge DVD" }));
    range.dispatchEvent(new FocusEvent("blur"));
    expect(range.valueAsNumber).toBe(90);
    expect(range).toHaveAttribute("aria-valuetext", "1:30");
    await userEvent.click(c.getByRole("button", { name: "Confirmer le déplacement" }));
    await waitFor(() => expect(range).toBeEnabled());
    await userEvent.click(c.getByRole("button", { name: "Avancer l’horloge DVD" }));
    expect(range.valueAsNumber).toBe(91);
    commit(100);
    expect(range.valueAsNumber).toBe(100);
    await userEvent.click(c.getByRole("button", { name: "Refuser le déplacement" }));
    await waitFor(() => expect(range.valueAsNumber).toBe(91));
    expect(c.getByText("Déplacement refusé par le lecteur DVD.")).toBeVisible();
    commit(80);
    await userEvent.click(c.getByRole("button", { name: "Changer le DVD" }));
    expect(range.valueAsNumber).toBe(10);
    // Keyboard input starts the successor gesture without a pointerdown.
    range.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    range.value = "20";
    range.dispatchEvent(new Event("input", { bubbles: true }));
    await userEvent.click(c.getByRole("button", { name: "Confirmer le déplacement" }));
    expect(range.valueAsNumber).toBe(20);
    range.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true }));
    expect(range.valueAsNumber).toBe(10);
    canvasElement.dataset.dvdDelayedSeekChecked = "passed";
  },
};

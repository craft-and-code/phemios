import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, fireEvent } from "storybook/test";
import { PlaybackVisualControls } from "../../../src/components/PlaybackVisualControls";
import { PlaybackLyrics } from "../../../src/components/PlaybackLyrics";
import { FrequencyBars } from "../../../src/components/FrequencyBars";
import {
  defaultPlaybackPresentation,
  nextFrequencyMode,
  playbackWords,
  playbackLayers,
} from "../../../src/visualizer/layers";
import type { PlaybackPresentation } from "../../../src/visualizer/layers";
import { t } from "../../../src/i18n";
const meta = {
  title: "Media/PlaybackVisualControls",
  component: PlaybackVisualControls,
  args: {
    scene: "sphere",
    lyricsVisible: true,
    synced: true,
    spectrum: false,
    barStyle: "gradient",
    bandsAvailable: true,
    onScene: () => {},
    onLyrics: () => {},
    onBands: () => {},
  },
  render: (args) => {
    const [scene, setScene] = createSignal<PlaybackPresentation>(args.scene),
      [floating, setFloating] = createSignal(true),
      [ordinary, setOrdinary] = createSignal(args.lyricsVisible),
      [bands, setBands] = createSignal<{ visible: boolean; style: "gradient" | "terminal" }>({
        visible: args.spectrum,
        style: args.barStyle,
      });
    return (
      <div class="component-scene">
        <PlaybackVisualControls
          globalSettings={args.globalSettings}
          albumCorrection={args.albumCorrection}
          correctionBypassed={args.correctionBypassed}
          scene={scene()}
          lyricsVisible={playbackWords(scene(), ordinary(), floating())}
          synced={args.synced}
          spectrum={bands().visible}
          barStyle={bands().style}
          bandsAvailable={args.bandsAvailable}
          onScene={setScene}
          onLyrics={() =>
            scene() === "floating" ? setFloating(!floating()) : setOrdinary(!ordinary())
          }
          onBands={() => setBands(nextFrequencyMode(bands().visible, bands().style))}
        />
        <PlaybackLyrics
          text="Le souffle de la nuit"
          cue="fixture:1"
          floating={scene() === "floating"}
          hidden={!playbackWords(scene(), ordinary(), floating())}
          typography={{ track: "fixture:controls", phase: 0 }}
        />
        <Show when={playbackLayers(scene(), bands().visible, args.bandsAvailable).frequencies}>
          <FrequencyBars
            levels={Array.from({ length: 24 }, (_, i) => 0.1 + (i % 5) / 6)}
            frequencies={Array.from({ length: 24 }, (_, i) => 31.5 * 2 ** (i / 2.4))}
            rate={44100}
            style={bands().style}
            playing={true}
            reference="fixture"
            position={100}
          />
        </Show>
      </div>
    );
  },
} satisfies Meta<typeof PlaybackVisualControls>;
export default meta;
type Story = StoryObj<typeof meta>;
export const DefaultFloating: Story = {
  args: { scene: defaultPlaybackPresentation },
  play: ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("button", { name: t("Paroles flottantes") })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(canvasElement.querySelector(".floating-lyrics")).toHaveTextContent(
      "Le souffle de la nuit",
    );
    canvasElement.dataset.defaultFloatingChecked = "passed";
  },
};
export const Cycle: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getAllByRole("button")).toHaveLength(8);
    await userEvent.click(c.getByRole("button", { name: t("Afficher les fréquences") }));
    expect(canvasElement.querySelectorAll(".frequency-bar")).toHaveLength(24);
    const labelColor = getComputedStyle(
      canvasElement.querySelector(".frequency-backdrop small")!,
    ).color;
    await userEvent.click(c.getByRole("button", { name: t("Barres du terminal Aède") }));
    expect(canvasElement.querySelectorAll(".terminal-band")).toHaveLength(24);
    expect(
      getComputedStyle(canvasElement.querySelector(".terminal-band i.lit")!).backgroundColor,
    ).toBe(labelColor);
    await userEvent.click(c.getByRole("button", { name: t("Masquer les fréquences") }));
    expect(canvasElement.querySelector(".frequency-backdrop")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: t("Afficher ou masquer les paroles") }));
    await userEvent.click(c.getByRole("button", { name: t("Paroles flottantes") }));
    const lyrics = c.getByRole("button", { name: t("Afficher ou masquer les paroles") });
    expect(lyrics).toBeEnabled();
    expect(lyrics).toHaveAttribute("aria-pressed", "true");
    await userEvent.click(lyrics);
    expect(lyrics).toHaveAttribute("aria-pressed", "false");
    expect(canvasElement.querySelector(".playback-current-lyrics")).toHaveAttribute("hidden");
    await userEvent.click(lyrics);
    expect(canvasElement.querySelector(".playback-current-lyrics")).not.toHaveAttribute("hidden");
    await userEvent.click(c.getByRole("button", { name: t("Paroles flottantes") }));
    expect(lyrics).toBeEnabled();
    expect(lyrics).toHaveAttribute("aria-pressed", "false");
    const dsp = c.getByRole("button", { name: t("Réglages DSP") });
    await userEvent.click(dsp);
    expect(dsp).toHaveAttribute("aria-pressed", "true");
    expect(lyrics).toBeDisabled();
    await userEvent.click(dsp);
    expect(lyrics).toBeEnabled();
    canvasElement.dataset.playbackVisualsChecked = "passed";
  },
};

export const SavedCorrection: Story = {
  args: { albumCorrection: true, correctionBypassed: true },
  play: ({ canvasElement }) => {
    const c = within(canvasElement),
      button = c.getByRole("button", { name: "Réglages DSP" });
    expect(c.getAllByRole("button")[0]).toBe(button);
    expect(button.getBoundingClientRect().top).toBeLessThan(
      c.getByRole("button", { name: "Pochette et détails de lecture" }).getBoundingClientRect().top,
    );
    expect(button).toHaveAttribute(
      "title",
      "Réglages DSP · Correction d’album enregistrée, non utilisée par cette sortie",
    );
    const dot = button.querySelector(".dsp-correction-dot")!.getBoundingClientRect(),
      box = button.getBoundingClientRect();
    expect(dot.width).toBe(5);
    expect(dot.left).toBeGreaterThan(box.left);
    expect(dot.right).toBeLessThan(box.right);
    canvasElement.dataset.savedCorrectionChecked = "passed";
  },
};

export const GlobalSettings: Story = {
  args: { globalSettings: true, albumCorrection: false, correctionBypassed: false },
  play: ({ canvasElement }) => {
    const c = within(canvasElement),
      button = c.getByRole("button", { name: "Réglages DSP" });
    expect(c.getAllByRole("button")[0]).toBe(button);
    expect(button).toHaveAttribute("title", "Réglages DSP · Réglages DSP globaux enregistrés");
    expect(button.querySelector(".dsp-correction-dot")).not.toHaveAttribute("hidden");
    const wheel = new WheelEvent("wheel", { deltaY: 150, bubbles: true, cancelable: true });
    fireEvent(button, wheel);
    expect(wheel.defaultPrevented).toBe(true);
    canvasElement.dataset.globalDspChecked = "passed";
  },
};

export const CoverDetails: Story = {
  args: { scene: "cover" },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const lyrics = c.getByRole("button", { name: t("Afficher ou masquer les paroles") });
    const bands = c.getByRole("button", { name: t("Afficher les fréquences") });
    const bounds = [...canvasElement.querySelectorAll(".scene-controls button")].map((button) =>
      button.getBoundingClientRect(),
    );
    expect(lyrics).toBeDisabled();
    expect(bands).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: t("Sphère") }));
    expect(lyrics).toBeEnabled();
    expect(lyrics).toHaveAttribute("aria-pressed", "true");
    expect(bands).toBeEnabled();
    await userEvent.click(bands);
    await userEvent.click(c.getByRole("button", { name: t("Barres du terminal Aède") }));
    await userEvent.click(c.getByRole("button", { name: t("Pochette et détails de lecture") }));
    expect(lyrics).toBeDisabled();
    expect(bands).toBeDisabled();
    expect(bands).toHaveAttribute("aria-pressed", "true");
    expect(getComputedStyle(bands).color).toBe(getComputedStyle(lyrics).color);
    expect(canvasElement.querySelector(".frequency-backdrop")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: t("Réglages DSP") }));
    expect(lyrics).toBeDisabled();
    expect(bands).toBeDisabled();
    expect(getComputedStyle(bands).color).toBe(getComputedStyle(lyrics).color);
    await userEvent.click(c.getByRole("button", { name: t("Sphère") }));
    expect(lyrics).toBeEnabled();
    expect(bands).toBeEnabled();
    expect(c.getByRole("button", { name: t("Masquer les fréquences") })).toBe(bands);
    expect(getComputedStyle(bands).color).toBe(getComputedStyle(lyrics).color);
    expect(canvasElement.querySelectorAll(".terminal-band")).toHaveLength(24);
    [...canvasElement.querySelectorAll(".scene-controls button")].forEach((button, i) => {
      const current = button.getBoundingClientRect();
      expect(Math.abs(current.top - bounds[i]!.top)).toBeLessThan(1);
      expect(Math.abs(current.left - bounds[i]!.left)).toBeLessThan(1);
    });
    await userEvent.click(c.getByRole("button", { name: t("Pochette et détails de lecture") }));
    canvasElement.dataset.coverControlsChecked = "passed";
  },
};

export const DspDisabled: Story = {
  args: { scene: "dsp", spectrum: true, barStyle: "terminal" },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const dsp = c.getByRole("button", { name: t("Réglages DSP") });
    const bands = c.getByRole("button", { name: t("Masquer les fréquences") });
    expect(bands).toBeDisabled();
    expect(bands).toHaveAttribute("aria-pressed", "true");
    expect(getComputedStyle(bands).color).toBe(
      getComputedStyle(c.getByRole("button", { name: t("Afficher ou masquer les paroles") })).color,
    );
    expect(getComputedStyle(bands).opacity).toBe(
      getComputedStyle(c.getByRole("button", { name: t("Afficher ou masquer les paroles") }))
        .opacity,
    );
    expect(getComputedStyle(bands).color).not.toBe(getComputedStyle(dsp).color);
    expect(canvasElement.querySelector(".frequency-backdrop")).toBeNull();
    canvasElement.dataset.dspDisabledChecked = "passed";
  },
};

import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, waitFor } from "storybook/test";
import documentSource from "../../../index.html?raw";
import startupCss from "../../../public/startup.css?raw";

/** The exact pre-bundle markup and styles, without loading App, IPC or accounts. */
function StartupSignal(props: { reducedMotion?: boolean }) {
  const signal = new DOMParser()
    .parseFromString(documentSource, "text/html")
    .getElementById("startup-signal")!;
  return (
    <>
      <style>
        {props.reducedMotion
          ? startupCss.replace("(prefers-reduced-motion: reduce)", "all")
          : startupCss}
      </style>
      {signal}
    </>
  );
}
const meta = {
  title: "Shell/StartupSignal",
  component: StartupSignal,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof StartupSignal>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Loading: Story = {
  play: async ({ canvasElement }) => {
    const signal = canvasElement.querySelector<HTMLElement>("#startup-signal")!;
    const bars = signal.querySelectorAll<HTMLElement>(".startup-signal-wave span");
    expect(bars).toHaveLength(13);
    const first = bars[0]!;
    expect(getComputedStyle(first).animationIterationCount).toBe("infinite");
    const initial = getComputedStyle(first).transform;
    await waitFor(() => expect(getComputedStyle(first).transform).not.toBe(initial));
    // Sampling the same loading interval must not leave every bar parked at its floor.
    const animations = [...bars].map((bar) => bar.getAnimations()[0]!);
    const times = animations.map((animation) => animation.currentTime);
    try {
      animations.forEach((animation) => animation.pause());
      const samples = [780, 840].map((time) => {
        animations.forEach((animation) => {
          animation.currentTime = time;
        });
        return [...bars].map((bar) => new DOMMatrixReadOnly(getComputedStyle(bar).transform).m22);
      });
      expect(
        Math.max(...samples[0]!.map((scale, index) => Math.abs(scale - samples[1]![index]!))),
      ).toBeGreaterThan(0.01);
    } finally {
      animations.forEach((animation, index) => {
        animation.currentTime = times[index]!;
        animation.play();
      });
    }
    const bounds = signal.getBoundingClientRect();
    for (const element of signal.querySelectorAll("h1, p, .startup-signal-wave")) {
      const rect = element.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
      expect(rect.right).toBeLessThanOrEqual(bounds.right);
    }
    canvasElement.dataset.startupSignalChecked = "passed";
  },
};
export const ReducedMotion: Story = {
  args: { reducedMotion: true },
  play: ({ canvasElement }) => {
    for (const element of canvasElement.querySelectorAll(".startup-signal-wave span, h1, p")) {
      expect(getComputedStyle(element).animationName).toBe("none");
      expect(getComputedStyle(element).opacity).toBe("1");
    }
    canvasElement.dataset.startupSignalReducedChecked = "passed";
  },
};

import { DurationToggle } from "../../../src/components/DurationToggle";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { PlayerTransport } from "../../../src/components/PlayerTransport";
import { expect, within, userEvent } from "storybook/test";
import { createSignal } from "solid-js";
import { CircularPlaybackActionsView } from "../../../src/components/CircularPlaybackActionsView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { Icon } from "../../../src/components/Icon";
import { PlayButton } from "../../../packages/ui/PlayButton";
const meta = {
  title: "Media/PlayerTransport",
  component: PlayerTransport,
  args: { controls: undefined, timeline: undefined },
  render: () => (
    <footer class="player-bar">
      <div />
      <PlayerTransport
        controls={
          <div class="play-control">
            <PlayButton class="play-button" state="play" label="Fictional Play" />
          </div>
        }
        timeline={
          <div class="playback-progress">
            <small>0:00</small>
            <div class="waveform-seek" />
            <small>2:00</small>
          </div>
        }
      />
      <div />
    </footer>
  ),
  parameters: {
    docs: {
      description: {
        component:
          "Actual shared footer slots. Controls are 38 px high and the waveform/live row is 28 px, keeping the axes fixed for all transports.",
      },
    },
  },
} satisfies Meta<typeof PlayerTransport>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Finite: Story = {};
export const StopBadge: Story = {
  render: () => {
    const [stops, setStops] = createSignal(0),
      [plays, setPlays] = createSignal(0),
      [disabled, setDisabled] = createSignal(false);
    return (
      <>
        <div style={{ padding: "20px" }}>
          <CircularPlaybackActionsView
            play={
              <button class="detail-play" aria-label="Reference Play">
                <Icon name="play" />
              </button>
            }
            append={
              <QueueAppendView
                reference="release:example"
                title="Reference"
                onAppend={async () => 1}
              />
            }
          />
        </div>
        <footer class="player-bar">
          <div />
          <PlayerTransport
            timeline={<div />}
            controls={
              <div class="play-control">
                <PlayButton
                  class="play-button"
                  state="play"
                  label="Fictional Play"
                  onClick={() => setPlays(plays() + 1)}
                />
                <button
                  class="icon-button transport-stop"
                  disabled={disabled()}
                  aria-label="Fictional Stop"
                  onClick={() => setStops(stops() + 1)}
                >
                  <Icon name="stop" />
                </button>
              </div>
            }
          />
          <div />
        </footer>
        <button onClick={() => setDisabled(true)}>Disable Stop</button>
        <output aria-label="Stops">{stops()}</output>
        <output aria-label="Plays">{plays()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      stop = canvas.getByRole("button", { name: "Fictional Stop" }),
      play = canvas.getByRole("button", { name: "Fictional Play" }),
      add = canvas.getByRole("button", { name: "Ajouter Reference à la suite" }),
      a = add.getBoundingClientRect(),
      s = stop.getBoundingClientRect(),
      p = play.getBoundingClientRect();
    expect(s.width).toBe(a.width);
    expect(s.height).toBe(a.height);
    expect(s.bottom - p.bottom).toBe(6);
    expect(s.right - p.right).toBe(8);
    for (const key of ["backgroundColor", "padding", "boxShadow"] as const)
      expect(getComputedStyle(stop)[key]).toBe(getComputedStyle(add)[key]);
    // Add deliberately lost its inner border; Stop retains the outlined badge.
    expect(getComputedStyle(add).borderTopWidth).toBe("0px");
    expect(getComputedStyle(stop).borderTopWidth).toBe("1px");
    expect(stop.querySelector("svg")!.getBoundingClientRect().width).toBe(
      add.querySelector("svg")!.getBoundingClientRect().width,
    );
    const hit = document.elementFromPoint(s.left + s.width / 2, s.top + s.height / 2);
    expect(stop.contains(hit)).toBe(true);
    await userEvent.click(stop);
    expect(canvas.getByLabelText("Stops")).toHaveTextContent("1");
    expect(canvas.getByLabelText("Plays")).toHaveTextContent("0");
    await userEvent.unhover(stop);
    await userEvent.click(canvas.getByRole("button", { name: "Disable Stop" }));
    expect(stop).toBeDisabled();
    expect(getComputedStyle(stop).opacity).toBe("1");
    expect(getComputedStyle(stop).backgroundColor).toBe(getComputedStyle(add).backgroundColor);
    expect(getComputedStyle(stop.querySelector("svg")!).opacity).toBe("0.5");
    canvasElement.dataset.playBadgeChecked = "passed";
  },
};

/** Both timeline clearance and outer column centres belong to the shared footer contract. */
export const FooterClearance: Story = {
  render: () => (
    <footer class="player-bar">
      <div class="now-playing">
        <div class="idle-cover" />
        <span>
          Example artist
          <br />
          <small>Example album</small>
        </span>
      </div>
      <PlayerTransport
        controls={<PlayButton class="play-button" state="play" label="Play" />}
        timeline={
          <div class="playback-progress">
            <small>0:00</small>
            <div class="waveform-seek" />
            <small>4:00</small>
          </div>
        }
      />
      <div class="player-options">
        <button class="icon-button" aria-label="Volume">
          <Icon name="volume" />
        </button>
      </div>
    </footer>
  ),
  play: async ({ canvasElement }) => {
    const footer = canvasElement.querySelector("footer")!.getBoundingClientRect();
    const centre = (rect: DOMRect) => rect.y + rect.height / 2;
    const timeline = canvasElement.querySelector(".playback-progress")!.getBoundingClientRect();
    expect(footer.bottom - timeline.bottom).toBeGreaterThanOrEqual(10);
    for (const selector of [".now-playing", ".player-options"]) {
      const rect = canvasElement.querySelector(selector)!.getBoundingClientRect();
      expect(Math.abs(centre(rect) - centre(footer))).toBeLessThanOrEqual(1);
    }
  },
};

export const StableDurationWidth: Story = {
  render: () => {
    const [duration, setDuration] = createSignal<number | null>(null);
    const [remaining, setRemaining] = createSignal(false);
    return (
      <>
        <button onClick={() => setDuration(duration() === null ? 240000 : null)}>
          Changer la durée connue
        </button>
        <footer class="player-bar">
          <div />
          <PlayerTransport
            controls={<PlayButton label="Lecture fictive" state="play" />}
            timeline={
              <div class="playback-progress">
                <small>0:10</small>
                <div class="waveform-seek" />
                <DurationToggle
                  duration={duration()}
                  position={10000}
                  remaining={remaining()}
                  onToggle={() => setRemaining(!remaining())}
                />
              </div>
            }
          />
          <div />
        </footer>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const waveform = canvasElement.querySelector(".waveform-seek")!;
    const initial = waveform.getBoundingClientRect();
    await userEvent.click(c.getByRole("button", { name: "Changer la durée connue" }));
    const known = waveform.getBoundingClientRect();
    expect(known.x).toBe(initial.x);
    expect(known.width).toBe(initial.width);
    await userEvent.click(c.getByRole("button", { name: "Afficher le temps restant" }));
    const remaining = waveform.getBoundingClientRect();
    expect(remaining.x).toBe(initial.x);
    expect(remaining.width).toBe(initial.width);
    const textBounds = (element: Element) => {
      const range = document.createRange();
      range.selectNodeContents(element);
      return range.getBoundingClientRect();
    };
    const left = textBounds(canvasElement.querySelector(".playback-progress > small")!);
    const right = textBounds(canvasElement.querySelector(".time-toggle")!);
    expect(Math.abs(remaining.left - left.right - (right.left - remaining.right))).toBeLessThan(1);
    expect(remaining.left - left.right).toBeGreaterThanOrEqual(5);
    expect(right.left - remaining.right).toBeLessThanOrEqual(7);
    canvasElement.dataset.durationWidthChecked = "passed";
  },
};

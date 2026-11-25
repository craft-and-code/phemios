import { createMediaLevel } from "../../../src/library/media-level";
import { footerTransport } from "../../../src/navigation/contextual-play";
import { Show } from "solid-js";
import { stationLogoBytes } from "../fixtures/station-logo";
import { PlayerTransport } from "../../../src/components/PlayerTransport";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { RadioPlayerBarView } from "../../../src/components/RadioPlayerBarView";
import { Icon } from "../../../src/components/Icon";
const meta = {
  title: "Media/RadioPlayer",
  component: RadioPlayerBarView,
  args: {
    station: { uuid: "fictional-station", name: "Example FM", country: "Fictional country" },
    status: "playing",
    error: "",
    volume: 0.5,
    onPrevious: () => {},
    onNext: () => {},
    onPause: () => {},
    onResume: () => {},
    onStop: () => {},
    onMute: () => {},
    onVolume: () => {},
  },
  argTypes: {
    status: { control: "select", options: ["idle", "connecting", "playing", "paused", "error"] },
  },
  parameters: {
    docs: {
      description: {
        component:
          "The actual radio footer presentation. All actions here are in-memory: no station resolves and no audio plays.",
      },
    },
  },
} satisfies Meta<typeof RadioPlayerBarView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Playing: Story = {};
export const Connecting: Story = { args: { status: "connecting" } };
export const Failed: Story = {
  args: { status: "error", error: "A fictional stream cannot be read. Try a different station." },
};
export const StableGeometry: Story = {
  render: (args) => {
    const [status, change] = createSignal(args.status),
      [volume, setVolume] = createSignal(args.volume),
      [viewOpen, setViewOpen] = createSignal(false);
    return (
      <section
        onClick={(event) => {
          if (
            event.target instanceof Element &&
            event.target.closest("[data-view-toggle='playback']")
          ) {
            event.preventDefault();
            setViewOpen(!viewOpen());
          }
        }}
      >
        <div class="component-controls">
          <button onClick={() => change("connecting")}>Connecting</button>
          <button onClick={() => change("playing")}>Playing</button>
          <button onClick={() => change("error")}>Error</button>
        </div>
        <RadioPlayerBarView
          {...args}
          status={status()}
          volume={volume()}
          playbackView={viewOpen()}
          error={
            status() === "error"
              ? "A fictional error long enough to wrap across several lines without moving the controls."
              : ""
          }
          onPause={() => change("paused")}
          onResume={() => change("playing")}
          onMute={() => setVolume((v) => (v ? 0 : 0.5))}
          onVolume={setVolume}
        />
        <footer class="player-bar" aria-label="Reference transport geometry">
          <div class="now-playing">
            <span>Fictional finite-track reference</span>
          </div>
          <PlayerTransport
            controls={
              <div class="play-control">
                <button class="play-button" aria-label="Reference Play">
                  <Icon name="play" />
                </button>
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
          <div class="player-options">
            <button class="speaker-button" aria-label="Reference Volume">
              <Icon name="volume" />
            </button>
          </div>
        </footer>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const radio = canvasElement.querySelector<HTMLElement>(".radio-player")!;
    const reference = canvasElement.querySelector<HTMLElement>("footer:not(.radio-player)")!;
    const geometry = (element: HTMLElement) => {
      const footer = element.getBoundingClientRect();
      return [".play-button", ".speaker-button"].map((selector) => {
        const rect = element.querySelector(selector)!.getBoundingClientRect();
        return rect.top + rect.height / 2 - footer.top;
      });
    };
    const baseline = geometry(matchMedia("(max-width: 520px)").matches ? radio : reference);
    const link = within(radio).getByRole("link", { name: "Ouvrir la vue Lecture" });
    expect(link).toHaveAttribute("href", "#/playback");
    expect(link).toHaveAttribute("data-view-toggle", "playback");
    await userEvent.click(link);
    expect(link).toHaveAttribute("aria-current", "page");
    await userEvent.click(link);
    expect(link).not.toHaveAttribute("aria-current");
    const settings = within(radio).getByRole("button", { name: "Réglages audio" });
    expect(settings).toBeDisabled();
    expect(getComputedStyle(settings).borderTopWidth).toBe("0px");
    const bounds = radio.getBoundingClientRect();
    const controls = Array.from(
      radio.querySelectorAll(
        ".now-playing > a, .transport-buttons button:not(.transport-stop), .player-options > a, .player-options > button",
      ),
    );
    const boxes = controls.map((control) => control.getBoundingClientRect());
    for (const box of boxes) {
      expect(box.left).toBeGreaterThanOrEqual(bounds.left);
      expect(box.right).toBeLessThanOrEqual(bounds.right);
    }
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        expect(a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom).toBe(
          false,
        );
      }
    }
    await userEvent.click(settings);
    expect(radio.querySelector(".audio-settings-panel")).toBeNull();
    for (const name of ["Connecting", "Playing", "Error"]) {
      await userEvent.click(canvas.getByRole("button", { name }));
      const actual = geometry(radio);
      if (name === "Error") {
        const message = radio.querySelector<HTMLElement>(".playback-feedback > span")!;
        expect(message.clientWidth).toBeGreaterThan(100);
        expect(message.clientHeight).toBeGreaterThan(20);
        expect(getComputedStyle(message).textOverflow).not.toBe("ellipsis");
        expect(message.scrollWidth).toBeLessThanOrEqual(message.clientWidth + 1);
        expect(message.scrollHeight).toBeLessThanOrEqual(message.clientHeight + 1);
      }
      actual.forEach((center, index) =>
        expect(Math.abs(center - baseline[index]!)).toBeLessThan(0.6),
      );
    }
    canvasElement.dataset.radioLogoChecked = "passed";
  },
};

export const StationLogo: Story = {
  args: { loadLogo: () => stationLogoBytes() },
  play: async ({ canvasElement }) => {
    await waitFor(() =>
      expect(canvasElement.querySelector<HTMLImageElement>(".idle-cover img")?.naturalWidth).toBe(
        40,
      ),
    );
    const link = within(canvasElement).getByRole("link", { name: "Ouvrir Radio" });
    expect(link).toHaveAttribute("href", "#/radio");
    const rect = link.getBoundingClientRect();
    const size = matchMedia("(max-width: 520px)").matches ? 32 : 48;
    expect(rect.width).toBe(size);
    expect(rect.height).toBe(size);
    canvasElement.dataset.radioLogoChecked = "passed";
  },
};

export const NavigationKeepsProgramme: Story = {
  render: (args) => {
    const [queue, setQueue] = createSignal(false);
    return (
      <>
        <button onClick={() => setQueue(!queue())}>Liste de lecture</button>
        <Show
          when={
            footerTransport({ queueView: queue(), queued: true, radio: true, podcast: false }) ===
            "radio"
          }
          fallback={<p>Album en attente</p>}
        >
          <RadioPlayerBarView {...args} />
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      footer = c.getByRole("contentinfo");
    expect(c.getByText("Example FM")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Liste de lecture" }));
    expect(c.getByRole("contentinfo")).toBe(footer);
    expect(c.getByText("Example FM")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Liste de lecture" }));
    expect(c.getByRole("contentinfo")).toBe(footer);
    canvasElement.dataset.footerNavigationChecked = "passed";
  },
};

export const MeasuredBars: Story = {
  render: (args) => {
    const [status, setStatus] = createSignal(args.status),
      [amplitude, setAmplitude] = createSignal(0.1);
    const level = createMediaLevel(
      () => (status() === "playing" ? args.station?.uuid : undefined),
      (target) => {
        target.fill(amplitude());
        return true;
      },
    );
    return (
      <>
        <button onClick={() => setAmplitude(0.9)}>Increase signal</button>
        <RadioPlayerBarView
          {...args}
          status={status()}
          level={level()}
          onPause={() => setStatus("paused")}
          onResume={() => setStatus("playing")}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      footer = canvasElement.querySelector("footer")!;
    const bars = () => Array.from(footer.querySelectorAll<HTMLElement>(".playing-bars > span"));
    await waitFor(() => expect(bars()).toHaveLength(4));
    await waitFor(() =>
      expect(Math.max(...bars().map((bar) => bar.getBoundingClientRect().height))).toBeGreaterThan(
        3,
      ),
    );
    const height = Math.max(...bars().map((bar) => bar.getBoundingClientRect().height));
    await userEvent.click(c.getByRole("button", { name: "Increase signal" }));
    await waitFor(() =>
      expect(Math.max(...bars().map((bar) => bar.getBoundingClientRect().height))).toBeGreaterThan(
        height + 2,
      ),
    );
    const indicator = footer.querySelector(".playing-bars")!.getBoundingClientRect(),
      title = footer.querySelector(".playing-title-placeholder")!.getBoundingClientRect();
    expect(indicator.right).toBeLessThanOrEqual(title.left);
    expect(Math.abs(indicator.y + indicator.height / 2 - title.y - title.height / 2)).toBeLessThan(
      1,
    );
    await userEvent.click(c.getByRole("button", { name: "Mettre la radio en pause" }));
    await waitFor(() =>
      expect(bars().map((bar) => bar.getBoundingClientRect().height)).toEqual([2, 2, 2, 2]),
    );
    await userEvent.click(c.getByRole("button", { name: "Reprendre la radio en direct" }));
    await waitFor(() =>
      expect(Math.max(...bars().map((bar) => bar.getBoundingClientRect().height))).toBeGreaterThan(
        5,
      ),
    );
    canvasElement.dataset.radioFooterBarsChecked = "passed";
  },
};

import type { ComponentProps } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { VideoPlayerBar } from "../../../src/components/VideoPlayerBar";
import { ReceiverActions, ReceiverButton } from "../../../src/components/ReceiverDialog";
import { Icon } from "../../../src/components/Icon";
import type { VideoSelection } from "../../../src/library/album-video-playback";

function Example() {
  const selection: VideoSelection = {
    album: {
      reference: "release:example",
      title: "Les heures bleues",
      artist: "artist:example",
      year: 2026,
      compilation: false,
      tags: [],
    },
    owner: { server: "", account: { id: "example", username: "example", role: "admin" } },
    list: {
      stream: true,
      compact: false,
      items: [{ id: "clip", name: "01 Lumières.mp4", bytes: 12000000, duration_ms: 120000 }],
    },
    video: { id: "clip", name: "01 Lumières.mp4", bytes: 12000000, duration_ms: 120000 },
    index: 0,
    follow: false,
  };
  const player: ComponentProps<typeof VideoPlayerBar>["player"] = {
    transportPlaying: () => true,
    source: () => ({ held: selection, url: "fixture:video", meterable: false, liveFrames: false }),
    status: () => "playing",
    canStep: () => false,
    step: () => false,
    title: () => "Lumières",
    level: () => 0.3,
    toggle: () => {},
    stop: () => {},
    position: () => 42,
    duration: () => 120,
    seek: () => {},
    volume: () => 0.5,
    mute: () => {},
    changeVolume: () => {},
  };
  return (
    <>
      <div style={{ "min-height": "440px", display: "flex", "align-items": "flex-end" }}>
        <VideoPlayerBar
          player={player}
          selection={selection}
          artist="Émile Varenne"
          playbackView
          artwork={
            <span class="artwork">
              <Icon name="video" />
            </span>
          }
          receivers={
            <ReceiverActions
              airplay={<ReceiverButton receiver="AirPlay" withLabel onOpen={() => {}} />}
              chromecast={
                <span class="presentation-control">
                  <ReceiverButton receiver="Chromecast" withLabel onOpen={() => {}} />
                </span>
              }
            />
          }
        />
      </div>
      <output aria-label="Video output checks"></output>
    </>
  );
}
const meta = { title: "Media/VideoPlayer", component: Example } satisfies Meta<typeof Example>;
export default meta;
type Story = StoryObj<typeof meta>;
export const TelevisionOutputs: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const settings = canvas.getByLabelText("Réglages audio");
    expect(settings).toBeEnabled();
    const trigger = settings.getBoundingClientRect();
    const hit = document.elementFromPoint(
      trigger.left + trigger.width / 2,
      trigger.top + trigger.height / 2,
    );
    expect(hit && settings.contains(hit)).toBe(true);
    await userEvent.click(settings);
    const cast = await canvas.findByRole("button", { name: "Chromecast" });
    const airplay = canvas.getByRole("button", { name: "AirPlay" });
    expect(cast).toBeEnabled();
    expect(airplay).toBeEnabled();
    const panel = canvasElement.querySelector(".audio-settings-panel")!.getBoundingClientRect();
    expect(panel.left).toBeGreaterThanOrEqual(0);
    expect(panel.right).toBeLessThanOrEqual(window.innerWidth);
    expect(panel.top).toBeGreaterThanOrEqual(0);
    expect(panel.bottom).toBeLessThanOrEqual(window.innerHeight);
    for (const button of [cast, airplay]) {
      const box = button.getBoundingClientRect();
      expect(box.width).toBeGreaterThanOrEqual(24);
      expect(box.height).toBeGreaterThanOrEqual(24);
      expect(box.left).toBeGreaterThanOrEqual(panel.left);
      expect(box.right).toBeLessThanOrEqual(panel.right);
    }
    const air = airplay.getBoundingClientRect(),
      castBox = cast.getBoundingClientRect();
    expect(air.right).toBeLessThan(castBox.left);
    expect(Math.abs(air.top - castBox.top)).toBeLessThan(1);
    expect(Math.abs(air.width - castBox.width)).toBeLessThan(1);
    expect(Math.abs(air.height - castBox.height)).toBeLessThan(1);
    airplay.focus();
    await userEvent.tab();
    expect(cast).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Fermer les réglages audio" }));
    await waitFor(() => expect(settings).toHaveFocus());
    canvasElement.dataset.videoOutputsChecked = "passed";
    canvas.getByLabelText("Video output checks").textContent = "passed";
  },
};

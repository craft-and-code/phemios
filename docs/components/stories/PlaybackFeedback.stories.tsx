import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, within, userEvent } from "storybook/test";
import { Feedback } from "../../../src/components/Feedback";

const message =
  "Lecture Aède refusée : Un enrichissement est en cours sur cette bibliothèque. Attendez sa fin avant de relancer la lecture.";
function Scene() {
  const [text, setText] = createSignal("");
  return (
    <footer class="player-bar" style={{ position: "fixed", inset: "auto 0 0" }}>
      <div class="now-playing">
        <span>Ensemble Horizons</span>
      </div>
      <Feedback class="playback-feedback" error persistent message={text()} />
      <button
        onClick={() => {
          setText("");
          queueMicrotask(() => setText(message));
        }}
      >
        Play
      </button>
      <div />
    </footer>
  );
}
const meta = { title: "Media/PlaybackFeedback", component: Scene } satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Enrichment: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      play = c.getByRole("button", { name: "Play" });
    const before = play.getBoundingClientRect();
    await userEvent.click(play);
    const notice = c.getByRole("alert");
    expect(notice).toHaveTextContent(message);
    const bounds = notice.getBoundingClientRect(),
      footer = play.closest("footer")!.getBoundingClientRect();
    expect(bounds.bottom).toBeLessThanOrEqual(footer.top);
    expect(bounds.left).toBeGreaterThanOrEqual(0);
    expect(bounds.right).toBeLessThanOrEqual(document.documentElement.clientWidth + 1);
    expect(notice.scrollWidth).toBeLessThanOrEqual(notice.clientWidth + 1);
    expect(notice.scrollHeight).toBeLessThanOrEqual(notice.clientHeight + 1);
    expect(play.getBoundingClientRect().top).toBe(before.top);
    await userEvent.click(within(notice).getByRole("button", { name: "Masquer la notification" }));
    expect(c.queryByRole("alert")).toBeNull();
    canvasElement.dataset.playbackFeedbackChecked = "passed";
    await userEvent.click(play);
    expect(c.getByRole("alert")).toBeVisible();
  },
};

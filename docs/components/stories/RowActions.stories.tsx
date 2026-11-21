import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { createSignal, For } from "solid-js";
import { Icon } from "../../../src/components/Icon";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { PlaybackActionsView } from "../../../src/components/PlaybackActionsView";
import { HistoryTrackRow } from "../../../src/components/HistoryTrackRow";
const meta = {
  title: "Controls/RowActions",
  render: () => (
    <For
      each={[
        "track-actions",
        "coverage-actions",
        "detail-export-actions",
        "history-row",
        "label-row",
        "collection-row",
        "density-compact",
      ]}
    >
      {(name) => (
        <div class={name}>
          <div
            class={name === "density-compact" ? "album-card" : ""}
            style={{ display: "flex", gap: "4px", "align-items": "center", padding: "8px" }}
          >
            <span>{name}</span>
            <button class="icon-button quiet" aria-label="Analysis">
              <Icon name="wave" />
            </button>
            <PlaybackActionsView
              class={
                name === "history-row" ? "history-play" : name === "label-row" ? "label-play" : ""
              }
              append={
                <QueueAppendView
                  reference="track:fixture"
                  title="Fixture"
                  onAppend={async () => 1}
                />
              }
              play={
                <CoverPlayView
                  reference="track:fixture"
                  title="Fixture"
                  class={
                    name === "history-row"
                      ? "history-play"
                      : name === "label-row"
                        ? "label-play"
                        : ""
                  }
                  onPlay={async () => {}}
                />
              }
            />
          </div>
        </div>
      )}
    </For>
  ),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Consistent: Story = {
  play: async ({ canvasElement }) => {
    for (const button of canvasElement.querySelectorAll("button.icon-button")) {
      const rect = button.getBoundingClientRect();
      expect(rect.width).toBe(30);
      expect(rect.height).toBe(30);
      const svg = button.querySelector("svg")!.getBoundingClientRect();
      expect(svg.width).toBe(18);
      expect(svg.height).toBe(18);
    }
    for (const group of canvasElement.querySelectorAll(".media-actions"))
      expect(getComputedStyle(group).gap).toBe("4px");
  },
};

/** Actual History rows and Album actions must share paint as well as dimensions. */
export const SharedActionPaint: Story = {
  render: () => {
    const [starts, setStarts] = createSignal(0);
    const [finish, setFinish] = createSignal<(() => void) | undefined>();
    const actions = (disabled = false, hold = false) => (
      <PlaybackActionsView
        class="history-play"
        append={
          <QueueAppendView
            reference="track:fixture"
            title="Les heures bleues"
            class="cover-play history-play"
            disabled={disabled}
            onAppend={async () => 1}
          />
        }
        play={
          <CoverPlayView
            reference="track:fixture"
            title="Les heures bleues"
            class="history-play"
            disabled={disabled}
            onPlay={async () => {
              if (!hold) return;
              setStarts((count) => count + 1);
              await new Promise<void>((resolve) => setFinish(() => resolve));
            }}
          />
        }
      />
    );
    return (
      <section class="history-page" style={{ width: "900px", "max-width": "100%" }}>
        <h2>Historique</h2>
        <ul class="personal-list">
          <For each={[false, true]}>
            {(disabled) => (
              <HistoryTrackRow
                row={{
                  track: "track:fixture",
                  title: disabled ? "Piste indisponible" : "Les heures bleues",
                  artist: "Camille Laurent",
                  album: "Lumières du soir",
                  at: 1700000000,
                  ms_played: 60000,
                  position_ms: null,
                  completed: false,
                  release: null,
                }}
                disabled={disabled}
                onPlay={() => {}}
                actions={actions(disabled, !disabled)}
              />
            )}
          </For>
        </ul>
        <h2>Album</h2>
        <div class="track-actions">{actions()}</div>
        <p>
          <output>Lectures simulées : {starts()}</output>
        </p>
        <button
          disabled={!finish()}
          onClick={() => {
            finish()?.();
            setFinish(undefined);
          }}
        >
          Terminer la lecture simulée
        </button>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    await userEvent.tab();
    const albumPlay = canvasElement.querySelector<HTMLButtonElement>(
      ".track-actions .play-action",
    )!;
    albumPlay.focus();
    const accent = getComputedStyle(albumPlay).color;
    albumPlay.blur();
    for (const button of canvasElement.querySelectorAll<HTMLButtonElement>(
      ".media-actions button",
    )) {
      const resting = getComputedStyle(button).backgroundColor;
      const rect = button.getBoundingClientRect();
      expect(rect.width).toBe(30);
      expect(rect.height).toBe(30);
      if (button.disabled) continue;
      button.focus();
      expect(button.matches(":focus-visible")).toBe(true);
      const focused = getComputedStyle(button);
      expect(focused.backgroundColor).toBe(resting);
      expect(focused.color).toBe(focused.borderTopColor);
      expect(focused.color).toBe(accent);
      expect(getComputedStyle(button.querySelector("svg")!).color).toBe(focused.color);
      button.blur();
    }
    const canvas = within(canvasElement);
    const play = canvasElement.querySelector<HTMLButtonElement>(".history-row .play-action")!;
    const resting = getComputedStyle(play).backgroundColor;
    await userEvent.click(play);
    expect(play).toBeDisabled();
    expect(play).toHaveAttribute("aria-busy", "true");
    expect(getComputedStyle(play).backgroundColor).toBe(resting);
    expect(getComputedStyle(play).color).toBe(accent);
    await userEvent.click(play);
    expect(canvas.getByText("Lectures simulées : 1")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Terminer la lecture simulée" }));
    await waitFor(() => expect(play).not.toBeDisabled());
    expect(play).toHaveAttribute("aria-busy", "false");
    const append = canvasElement.querySelector<HTMLButtonElement>(".history-row .queue-append")!;
    const label = append.getAttribute("aria-label");
    await userEvent.click(append);
    await waitFor(() => expect(append).toHaveClass("download-complete"));
    expect(append).toHaveAttribute("aria-label", label);
    expect(append).toHaveAttribute("title", "Ajouté à la liste de lecture");
    expect(getComputedStyle(append).backgroundColor).toBe(resting);
    canvasElement.dataset.sharedActionPaintChecked = "passed";
  },
};

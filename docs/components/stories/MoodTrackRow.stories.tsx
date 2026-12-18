import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { MoodSelectionActions } from "../../../src/components/MoodSelectionActions";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { MoodTrackRow } from "../../../src/components/MoodTrackRow";
import { QueueAppendView } from "../../../src/components/QueueAppendView";

const track = {
  reference: "track:/fixture/a.flac",
  title: "Une longue soirée en musique",
  release: null,
  reason: { tag: null, genre: "Ambient" },
  number: 1,
  album_total: 1,
};
const append = fn(async () => 1);
const editMood = fn();
const playMood = fn();
const meta = {
  title: "Data/MoodTrackRow",
  component: MoodTrackRow,
  args: { item: track, append: null, playDisabled: false, onPlay: fn(async () => undefined) },
  render: (args) => (
    <div class="moods-page">
      <StickyHeader separator={false}>
        <div class="page-heading mood-selection-heading">
          <div class="mood-heading">
            <h1>Relaxation</h1>
            <p class="muted">1 piste</p>
          </div>
          <MoodSelectionActions
            colorOnly={false}
            canEdit
            hasTracks
            playDisabled={false}
            onEdit={editMood}
            onPlay={playMood}
          />
        </div>
      </StickyHeader>
      <ul class="mood-tracks">
        <MoodTrackRow
          {...args}
          append={
            <QueueAppendView reference={track.reference} title={track.title} onAppend={append} />
          }
        />
      </ul>
    </div>
  ),
} satisfies Meta<typeof MoodTrackRow>;
export default meta;
type Story = StoryObj<typeof meta>;

export const RowActions: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const add = canvas.getByRole("button", { name: `Ajouter ${track.title} à la suite` });
    const play = canvas.getByRole("button", { name: `Lire ${track.title}` });
    const edit = canvas.getByRole("button", { name: "Modifier l’ambiance" });
    const playAll = canvas.getByRole("button", { name: "Lire cette ambiance" });
    const editor = edit.getBoundingClientRect();
    const wholeMood = playAll.getBoundingClientRect();
    expect(wholeMood.height).toBe(editor.height);
    expect(wholeMood.top).toBe(editor.top);
    const row = play.closest("li")!.getBoundingClientRect();
    const a = add.getBoundingClientRect(),
      b = play.getBoundingClientRect();
    const playStyle = getComputedStyle(play);
    const rowSize = parseFloat(playStyle.getPropertyValue("--row-action-size"));
    const glyphSize = parseFloat(playStyle.getPropertyValue("--row-action-icon-size"));
    expect(b.width).toBe(rowSize);
    expect(b.height).toBe(rowSize);
    expect(play.querySelector("svg")!.getBoundingClientRect().width).toBe(glyphSize);
    expect(a.width).toBe(b.width);
    expect(a.height).toBe(b.height);
    expect(add.querySelector("svg")!.getBoundingClientRect().width).toBeLessThan(glyphSize);
    expect(playStyle.backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(playStyle.borderTopWidth).toBe(getComputedStyle(add).borderTopWidth);
    expect(playStyle.borderTopColor).toBe(getComputedStyle(add).borderTopColor);
    await userEvent.hover(play);
    expect(getComputedStyle(play).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    await userEvent.unhover(play);
    expect(Math.abs(a.top + a.height / 2 - (b.top + b.height / 2))).toBeLessThan(1);
    expect(b.right).toBeLessThanOrEqual(row.right);
    await userEvent.click(edit);
    expect(editMood).toHaveBeenCalledOnce();
    await userEvent.click(playAll);
    expect(playMood).toHaveBeenCalledOnce();
    canvasElement.dataset.moodRowGeometry = "passed";
    await userEvent.click(add);
    expect(append).toHaveBeenCalledOnce();
    expect(args.onPlay).not.toHaveBeenCalled();
    canvas.getByRole("link", { name: new RegExp(track.title) }).focus();
    await userEvent.tab();
    expect(add).toHaveFocus();
    await userEvent.tab();
    expect(play).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(args.onPlay).toHaveBeenCalledOnce();
    canvasElement.dataset.moodRowChecked = "passed";
  },
};

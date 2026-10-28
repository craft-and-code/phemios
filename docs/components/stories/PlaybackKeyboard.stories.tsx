import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { shortcutTargetIsEditing } from "../../../src/navigation/shortcut-target";
import { defaultShortcuts, shortcutAction } from "../../../src/navigation/shortcuts-policy";
const meta = {
  title: "Controls/PlaybackKeyboard",
  render: () => {
    const [plays, setPlays] = createSignal(0),
      [stops, setStops] = createSignal(0),
      [global, setGlobal] = createSignal(0);
    return (
      <div
        onKeyDown={(event) => {
          const editing = shortcutTargetIsEditing(
            event,
            event.target instanceof Element ? event.target : null,
          );
          if (shortcutAction(event, defaultShortcuts, editing) === "toggle") {
            event.preventDefault();
            setGlobal(global() + 1);
          }
        }}
      >
        <button onClick={() => setPlays(plays() + 1)}>Play selected track</button>
        <button onClick={() => setStops(stops() + 1)}>Stop selected track</button>
        <div tabIndex={0} aria-label="Catalogue background">
          Catalogue background
        </div>
        <output aria-label="Track plays">{plays()}</output>
        <output aria-label="Track stops">{stops()}</output>
        <output aria-label="Global toggles">{global()}</output>
      </div>
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const FocusedActions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    canvas.getByRole("button", { name: "Play selected track" }).focus();
    await userEvent.keyboard(" ");
    expect(canvas.getByLabelText("Track plays")).toHaveTextContent("1");
    expect(canvas.getByLabelText("Global toggles")).toHaveTextContent("0");
    canvas.getByRole("button", { name: "Stop selected track" }).focus();
    await userEvent.keyboard(" ");
    expect(canvas.getByLabelText("Track stops")).toHaveTextContent("1");
    expect(canvas.getByLabelText("Global toggles")).toHaveTextContent("0");
    canvas.getByLabelText("Catalogue background").focus();
    await userEvent.keyboard(" ");
    expect(canvas.getByLabelText("Global toggles")).toHaveTextContent("1");
    expect(canvas.getByLabelText("Track plays")).toHaveTextContent("1");
    expect(canvas.getByLabelText("Track stops")).toHaveTextContent("1");
  },
};

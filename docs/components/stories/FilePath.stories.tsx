import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, fireEvent, userEvent, within } from "storybook/test";
import { FilePathView } from "../../../src/components/FilePathView";
const path = "/music/Mira Holt/Strange Harbour/01 - Paper Boats (a rather long file name).flac";
const meta = { title: "Controls/FilePath", component: FilePathView } satisfies Meta<
  typeof FilePathView
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const LocalAndRemote: Story = {
  args: { path },
  render: () => {
    const [opened, setOpened] = createSignal(0),
      [busy, setBusy] = createSignal(false);
    return (
      <div class="track-path" style={{ width: "260px" }}>
        <FilePathView path={path} busy={busy()} onReveal={() => setOpened((n) => n + 1)} />
        <p>
          <FilePathView path="/srv/remote/music.flac" />
        </p>
        <button onClick={() => setBusy(true)}>Occuper</button>
        <output aria-label="Opened">{opened()}</output>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const button = c.getByRole("button", { name: `Afficher ${path} dans l’explorateur` });
    const opened = () => c.getByLabelText("Opened").textContent;
    // A path on a server stays plain text.
    expect(c.queryByRole("button", { name: /remote/ })).toBeNull();
    expect(getComputedStyle(button).userSelect).toBe("text");
    expect(button.scrollWidth).toBeLessThanOrEqual(260);
    await userEvent.click(button);
    expect(opened()).toBe("1");
    button.focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(opened()).toBe("3");
    // Dragging to select the text does not open anything.
    fireEvent.pointerDown(button, { clientX: 10, clientY: 10 });
    fireEvent.click(button, { clientX: 90, clientY: 12, detail: 1 });
    expect(opened()).toBe("3");
    await userEvent.click(c.getByRole("button", { name: "Occuper" }));
    await userEvent.click(button);
    expect(opened()).toBe("3");
    canvasElement.dataset.filePathChecked = "passed";
  },
};

import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { NoteEditor } from "../../../src/components/NoteEditor";
import { expect, within, waitFor } from "storybook/test";
import { controlledValue } from "../fixtures/controlled";
const meta = {
  title: "Controls/NoteEditor",
  component: NoteEditor,
  args: {
    value: "An **example note**, with *fictional* text.\n\n- First idea\n- Second idea",
    disabled: false,
    viewOnly: false,
    onChange: () => {},
    onRead: () => {},
    onUnavailable: () => {},
  },
  render: (args) => {
    const [value, change] = controlledValue(() => args.value);
    return (
      <>
        <NoteEditor {...args} value={value()} onChange={change} />
        <output class="component-readout">{value()}</output>
      </>
    );
  },
  parameters: {
    docs: {
      description: {
        component:
          "The actual lazy Milkdown editor. Markdown and editing remain in memory; no note is read or saved to an account.",
      },
    },
  },
} satisfies Meta<typeof NoteEditor>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Editing: Story = {
  play: async ({ canvasElement }) => {
    const note = await within(canvasElement).findByRole("textbox", { name: "Notes personnelles" });
    const area = canvasElement.querySelector<HTMLElement>(".note-document")!;
    expect(getComputedStyle(area).resize).toBe("vertical");
    const start = area.getBoundingClientRect();
    area.style.height = `${start.height + 80}px`;
    expect(area.getBoundingClientRect().width).toBe(start.width);
    expect(note.getBoundingClientRect().height).toBeGreaterThanOrEqual(start.height + 79);
    area.style.removeProperty("height");
    canvasElement.dataset.noteResizeChecked = "passed";
  },
};
export const ReadOnly: Story = { args: { disabled: true, viewOnly: true } };

export const InertMedia: Story = {
  args: {
    disabled: true,
    viewOnly: true,
    value:
      'A [link](https://example.invalid).\n\n![Portrait](https://example.invalid/image.jpg)\n\n<script>throw new Error("must not execute")</script>',
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector(".ProseMirror")).not.toBeNull());
    expect(canvasElement.querySelector("img[src], a[href], script")).toBeNull();
    expect(canvasElement.querySelector(".note-media")).toHaveTextContent("Portrait");
    expect(canvasElement.querySelector("[contenteditable=true]")).toBeNull();
    expect(within(canvasElement).queryByRole("alert")).not.toBeInTheDocument();
    canvasElement.dataset.inertMediaChecked = "passed";
  },
};

/** A section heading has its own name, independently from metadata Title fields. */
export const EnglishHeading: Story = {
  globals: { language: "en" },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(await canvas.findByRole("button", { name: /^Heading$/ })).toBeVisible();
    expect(canvas.queryByRole("button", { name: /^Title$/ })).not.toBeInTheDocument();
    canvasElement.dataset.noteHeadingChecked = "passed";
  },
};

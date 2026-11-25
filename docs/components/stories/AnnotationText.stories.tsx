import { DownloadButton } from "../../../src/components/DownloadButton";
import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { AnnotationText } from "../../../src/components/AnnotationText";

const sampleNote = "À réécouter en concert.";
const meta = {
  title: "Catalog/AnnotationText",
  component: AnnotationText,
  args: {
    tags: ["Concert", "À découvrir"],
    note: sampleNote,
    editing: false,
    disabled: false,
    onEdit: () => {},
    children: null,
  },
  render: (args) => {
    const [editing, setEditing] = createSignal(false);
    return (
      <section class="annotation-panel">
        <AnnotationText {...args} editing={editing()} onEdit={() => setEditing(true)}>
          <p>Formulaire d’édition</p>
        </AnnotationText>
      </section>
    );
  },
} satisfies Meta<typeof AnnotationText>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Both: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const title = canvas.getByRole("heading", { name: "Étiquettes et notes personnelles" });
    const pencil = canvas.getByRole("button", { name: "Modifier les étiquettes et notes" });
    const heading = title.getBoundingClientRect();
    const button = pencil.getBoundingClientRect();
    expect(button.left).toBeGreaterThanOrEqual(heading.right);
    expect(
      Math.abs(button.top + button.height / 2 - heading.top - heading.height / 2),
    ).toBeLessThan(1);
    expect(canvas.queryByRole("heading", { name: /^Notes personnelles$/ })).toBeNull();
    expect(canvas.queryByText("Aucune note personnelle.")).toBeNull();
    expect(canvas.queryByText("Aucune étiquette personnelle.")).toBeNull();
    if (args.tags.length)
      expect(canvas.getByRole("group", { name: "Étiquettes enregistrées" })).toHaveTextContent(
        "Concert",
      );
    else expect(canvas.queryByRole("group", { name: "Étiquettes enregistrées" })).toBeNull();
    if (args.note) expect(await canvas.findByText(sampleNote)).toBeVisible();
    else expect(canvas.queryByText(sampleNote)).toBeNull();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    await userEvent.click(pencil);
    expect(canvas.getByText("Formulaire d’édition")).toBeVisible();
    canvasElement.dataset.annotationChecked = "passed";
  },
};
export const TagsOnly: Story = { ...Both, args: { note: "" } };
export const NoteOnly: Story = { ...Both, args: { tags: [] } };
export const Empty: Story = { ...Both, args: { tags: [], note: "" } };
export const Narrow: Story = {
  ...Both,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const IconActions: Story = {
  args: {
    tags: [],
    note: "",
    actions: <DownloadButton label="Télécharger la note personnelle" onClick={async () => {}} />,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const edit = canvas.getByRole("button", { name: "Modifier les étiquettes et notes" });
    const download = canvas.getByRole("button", { name: "Télécharger la note personnelle" });
    for (const button of [edit, download]) {
      button.blur();
      const probe = document.createElement("span");
      probe.style.color = "var(--border)";
      button.append(probe);
      expect(getComputedStyle(button).borderTopColor).toBe(getComputedStyle(probe).color);
      probe.remove();
      expect(button.getBoundingClientRect().width).toBe(36);
      await userEvent.tab();
      button.focus();
      expect(button.matches(":focus-visible")).toBe(true);
      expect(getComputedStyle(button).borderTopColor).toBe(getComputedStyle(button).color);
    }
    expect(edit.getBoundingClientRect().top).toBe(download.getBoundingClientRect().top);
    canvasElement.dataset.annotationIconsChecked = "passed";
  },
};

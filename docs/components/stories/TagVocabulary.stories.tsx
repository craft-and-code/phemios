import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { TagVocabularyEditor } from "../fixtures/TagVocabularyEditor";
const meta = { title: "Settings/TagVocabulary", component: TagVocabularyEditor } satisfies Meta<
  typeof TagVocabularyEditor
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Interactive: Story = {
  play: ({ canvasElement }) => {
    expect(
      within(canvasElement).getByRole("listbox", { name: "Ordre des étiquettes proposées" }),
    ).toBeVisible();
    canvasElement.dataset.tagVocabularyChecked = "passed";
  },
};
export const SortingAndQuickChoices: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      list = canvas.getByRole("listbox", { name: "Ordre des étiquettes proposées" });
    const rows = () =>
      within(list)
        .getAllByRole("option")
        .map((row) => row.getAttribute("data-object-item"));
    expect(rows().slice(0, 3)).toEqual(["Tag 10", "Tag 2", "Album"]);
    await userEvent.click(canvas.getByRole("button", { name: "Trier les étiquettes de A à Z" }));
    expect(rows().slice(-2)).toEqual(["Tag 2", "Tag 10"]);
    await userEvent.click(within(list).getByRole("option", { name: "Tag 10" }));
    await userEvent.keyboard("{Alt>}{ArrowUp}{/Alt}");
    expect(rows().slice(-2)).toEqual(["Tag 10", "Tag 2"]);
    const editor = within(canvasElement.querySelector<HTMLElement>(".tag-editor")!);
    const quick = editor.getByRole("group", { name: "Accès rapide aux étiquettes" });
    expect(
      within(quick)
        .getAllByRole("button")
        .map((b) => b.textContent),
    ).toEqual(rows().slice(0, 10));
    const input = editor.getByRole("combobox");
    await userEvent.type(input, "unfinished");
    await userEvent.click(within(quick).getByRole("button", { name: "Live" }));
    expect(input).toHaveValue("unfinished");
    expect(editor.getByRole("button", { name: "Retirer l’étiquette Live" })).toBeVisible();
    expect(within(quick).getByRole("button", { name: "Live" })).toBeDisabled();
    await userEvent.clear(input);
    await userEvent.type(input, "ta");
    expect(editor.getAllByRole("option").map((row) => row.textContent)).toEqual([
      "Tag 10",
      "Tag 2",
    ]);
    await userEvent.click(editor.getByRole("option", { name: "Tag 10" }));
    expect(editor.getByRole("button", { name: "Retirer l’étiquette Tag 10" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Change fixture owner" }));
    expect(rows().slice(-2)).toEqual(["Tag 2", "Tag 10"]);
    expect(editor.queryByRole("button", { name: "Retirer l’étiquette Live" })).toBeNull();
    canvasElement.dataset.tagVocabularyChecked = "passed";
  },
};

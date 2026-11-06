import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { CollectionEditorDialog } from "../../../src/components/CollectionEditorDialog";
import { CollectionEditView } from "../../../src/components/CollectionEditView";
function Scene(props: { manual?: boolean }) {
  const [open, setOpen] = createSignal(false),
    [name, setName] = createSignal("Horizons"),
    [saved, setSaved] = createSignal(0),
    [searched, setSearched] = createSignal(0);
  return (
    <>
      <button onClick={() => setOpen(true)}>Modifier</button>
      <Show when={open()}>
        <CollectionEditorDialog busy={false} onClose={() => setOpen(false)}>
          <CollectionEditView
            name={name()}
            expression="genre:jazz"
            kind={props.manual ? "manual" : "smart"}
            busy={false}
            error=""
            onName={setName}
            onExpression={() => {}}
            onSave={() => setSaved((n) => n + 1)}
            onClose={() => setOpen(false)}
          >
            <div class="manual-collection-inline" style={{ "min-height": "900px" }}>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  setSearched((n) => n + 1);
                }}
              >
                <label>
                  Rechercher au contenu
                  <input />
                </label>
                <button type="submit">Rechercher</button>
              </form>
              <p>Contenu manuel de la collection</p>
            </div>
          </CollectionEditView>
        </CollectionEditorDialog>
      </Show>
      <output aria-label="Saved">{saved()}</output>
      <output aria-label="Searched">{searched()}</output>
    </>
  );
}
const meta = {
  title: "Collections/EditorFooter",
  component: Scene,
  args: { manual: false },
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Definition: Story = {
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Modifier" }));
    const dialog = within(document.body).getByRole("dialog"),
      d = within(dialog);
    const save = d.getByRole("button", { name: "Enregistrer les modifications" });
    const footer = save.parentElement!;
    const bottom =
      dialog.getBoundingClientRect().bottom -
      parseFloat(getComputedStyle(dialog).paddingBottom) -
      parseFloat(getComputedStyle(dialog).borderBottomWidth);
    expect(Math.abs(footer.getBoundingClientRect().bottom - bottom)).toBeLessThan(1);
    if (args.manual) {
      const search = d.getByRole("button", { name: "Rechercher" });
      expect(save.getBoundingClientRect().top).toBeGreaterThan(
        search.getBoundingClientRect().bottom,
      );
      await userEvent.click(search);
      expect(c.getByLabelText("Searched")).toHaveTextContent("1");
      expect(c.getByLabelText("Saved")).toHaveTextContent("0");
      const scroller = dialog.querySelector<HTMLElement>(".collection-editor-body") ?? dialog;
      const before = save.getBoundingClientRect();
      scroller.scrollTop = scroller.scrollHeight;
      expect(scroller.scrollTop).toBeGreaterThan(100);
      expect(Math.abs(save.getBoundingClientRect().top - before.top)).toBeLessThan(1);
    }
    const input = d.getByRole("textbox", { name: "Nom de la collection" });
    await userEvent.clear(input);
    await userEvent.click(save);
    expect(c.getByLabelText("Saved")).toHaveTextContent("0");
    await userEvent.type(input, "Horizons{Enter}");
    expect(c.getByLabelText("Saved")).toHaveTextContent("1");
    await userEvent.click(save);
    expect(c.getByLabelText("Saved")).toHaveTextContent("2");
    const close = within(footer).getByRole("button", { name: "Fermer" });
    await userEvent.click(close);
    expect(within(document.body).queryByRole("dialog")).toBeNull();
    canvasElement.dataset.collectionFooterChecked = "passed";
  },
};
export const ManualContent: Story = { ...Definition, args: { manual: true } };

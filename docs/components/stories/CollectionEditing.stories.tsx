import { IconButton } from "../../../packages/ui/IconButton";
import { DeleteCollectionView } from "../../../src/components/DeleteCollectionView";
import { t } from "../../../src/i18n";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { CollectionCreateView } from "../../../src/components/CollectionCreateView";
import { CollectionEditView } from "../../../src/components/CollectionEditView";
import { CollectionTitle } from "../../../src/components/CollectionTitle";
import { CollectionModeView } from "../../../src/components/CollectionModeView";
import { QueueAddView } from "../../../src/components/QueueAddView";
import { Icon } from "../../../src/components/Icon";
const meta = {
  title: "Collections/Editing",
  component: CollectionEditView,
  args: {
    name: "Evening",
    expression: "genre:Jazz",
    kind: "smart",
    busy: false,
    error: "",
    onName: () => {},
    onExpression: () => {},
    onSave: () => {},
    onClose: () => {},
  },
  render: (args) => {
    const [name, setName] = createSignal(args.name),
      [expression, setExpression] = createSignal(args.expression),
      [editing, setEditing] = createSignal(false),
      [saved, setSaved] = createSignal("");
    return (
      <div style={{ width: "850px", "max-width": "100%" }} class="personal-page">
        <ul class="personal-list">
          <li class="collection-row">
            <div class="collection-name">
              <CollectionTitle name={name()}>
                <CollectionModeView
                  name={name()}
                  kind={args.kind}
                  editing={editing()}
                  canRestore={args.kind === "manual"}
                  count={2}
                  disabled={false}
                  busy={false}
                  error=""
                  onFreeze={() => {}}
                  onRestore={() => {}}
                />
              </CollectionTitle>
              <span class="collection-duration">40 min</span>
              <IconButton
                class="icon-button quiet collection-edit"
                label="Modifier la collection Evening"
                onClick={() => setEditing(!editing())}
                icon={<Icon name="edit" />}
              />
              <DeleteCollectionView
                name="Evening"
                confirming={false}
                onOpen={() => {}}
                onCancel={() => {}}
                onConfirm={() => {}}
              />
            </div>
            <button class="icon-button quiet" aria-label="Lire Evening">
              <Icon name="play" />
            </button>
            <Show when={editing()}>
              <CollectionEditView
                {...args}
                name={name()}
                expression={expression()}
                onName={setName}
                onExpression={setExpression}
                onSave={() => setSaved(`${name()} · ${expression()}`)}
                onAdvanced={() => setSaved(`Advanced: ${expression()}`)}
                onClose={() => setEditing(false)}
              >
                <QueueAddView
                  category="tracks"
                  categories={["albums", "tracks"]}
                  title="Ajouter au contenu"
                  footer="Choix manuel de la collection"
                  query=""
                  rows={[
                    {
                      key: "one",
                      reference: "track:one",
                      title: "Another Morning",
                      detail: "First Album",
                      source: "local",
                    },
                  ]}
                  loading={false}
                  pending=""
                  added=""
                  error=""
                  more={false}
                  offset={0}
                  origins={false}
                  image={() => undefined}
                  disabled={() => ""}
                  onQuery={() => {}}
                  onCategory={() => {}}
                  onOffset={() => {}}
                  onRefresh={() => {}}
                  onCancel={() => {}}
                  onAdd={(row) => setSaved(row.title)}
                  actionLabel={(row) => `Ajouter ${row.title} à la collection`}
                />
              </CollectionEditView>
            </Show>
          </li>
        </ul>
        <output>{saved()}</output>
      </div>
    );
  },
} satisfies Meta<typeof CollectionEditView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const IntelligentRule: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const title = canvasElement.querySelector(".collection-title")!,
      name = c.getByText("Evening", { exact: true }),
      mode = c.getByText("Intelligente");
    expect(title.contains(mode)).toBe(true);
    const textRange = document.createRange();
    textRange.selectNodeContents(name);
    expect(
      mode.getBoundingClientRect().left - textRange.getBoundingClientRect().right,
    ).toBeLessThanOrEqual(12);
    expect(mode.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      name.getBoundingClientRect().right,
    );
    await userEvent.click(c.getByRole("button", { name: "Modifier la collection Evening" }));
    const titleBox = c
      .getByRole("heading", { name: "Modifier la collection" })
      .getBoundingClientRect();
    const nameLabel = c
      .getByRole("textbox", { name: "Nom de la collection" })
      .closest("label")!
      .getBoundingClientRect();
    expect(nameLabel.top - titleBox.bottom).toBeLessThanOrEqual(24);
    await userEvent.click(c.getByRole("button", { name: "Modifier dans la Recherche avancée" }));
    await expect(c.getByRole("status")).toHaveTextContent("Advanced: genre:Jazz");
    const rule = c.getByRole("textbox", { name: "Règle Aède" });
    await userEvent.clear(rule);
    await userEvent.type(rule, "genre:Classical");
    await userEvent.click(c.getByRole("button", { name: "Enregistrer les modifications" }));
    await expect(c.getByRole("status")).toHaveTextContent("Evening · genre:Classical");
    const editor = canvasElement.querySelector(".collection-inline-editor")!,
      heading = canvasElement.querySelector(".collection-name")!;
    expect(editor.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      heading.getBoundingClientRect().bottom,
    );
  },
};
export const ManualContent: Story = {
  args: { kind: "manual" },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Modifier la collection Evening" }));
    await expect(c.queryByRole("textbox", { name: "Règle Aède" })).toBeNull();
    await expect(c.getByRole("searchbox")).toBeVisible();
    await userEvent.click(
      c.getByRole("button", { name: "Ajouter Another Morning à la collection" }),
    );
    await expect(c.getByRole("status")).toHaveTextContent("Another Morning");
  },
};
export const FrozenCreation: Story = {
  render: () => {
    const [name, setName] = createSignal(""),
      [freeze, setFreeze] = createSignal(false),
      [result, setResult] = createSignal("");
    return (
      <>
        <dialog open class="collection-dialog">
          <CollectionCreateView
            source="local"
            name={name()}
            freeze={freeze()}
            busy={false}
            writable={true}
            error=""
            onName={setName}
            onFreeze={setFreeze}
            onClose={() => {}}
            onSave={() => setResult(freeze() ? "Frozen" : "Smart")}
            onClearError={() => {}}
          />
          <output>{result()}</output>
        </dialog>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(c.getByRole("textbox", { name: t("Nom") }), "Evening");
    const checkbox = c.getByRole("checkbox", { name: t("Figer les résultats dès la création") }),
      name = c.getByRole("textbox", { name: t("Nom") });
    const dialog = canvasElement.querySelector("dialog")!;
    expect(checkbox.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      name.getBoundingClientRect().bottom,
    );
    const label = checkbox.closest("label")!,
      walker = document.createTreeWalker(label, NodeFilter.SHOW_TEXT);
    let text: Node | null;
    do {
      text = walker.nextNode();
    } while (text && !text.textContent?.trim());
    const textRange = document.createRange();
    textRange.selectNodeContents(text!);
    const a = checkbox.getBoundingClientRect(),
      b = textRange.getBoundingClientRect();
    expect(Math.abs((a.top + a.bottom - b.top - b.bottom) / 2)).toBeLessThanOrEqual(3);
    expect(textRange.getClientRects().length).toBe(1);
    const before = dialog.getBoundingClientRect();
    await userEvent.click(
      c.getByRole("checkbox", { name: t("Figer les résultats dès la création") }),
    );
    expect(Math.abs(dialog.getBoundingClientRect().width - before.width)).toBeLessThan(0.5);
    expect(Math.abs(dialog.getBoundingClientRect().height - before.height)).toBeLessThan(0.5);
    await userEvent.click(checkbox);
    expect(Math.abs(dialog.getBoundingClientRect().width - before.width)).toBeLessThan(0.5);
    expect(Math.abs(dialog.getBoundingClientRect().height - before.height)).toBeLessThan(0.5);
    await userEvent.click(checkbox);
    await userEvent.click(c.getByRole("button", { name: t("Créer la collection") }));
    await expect(c.getByRole("status")).toHaveTextContent("Frozen");
  },
};

export const FrozenCreationEnglish: Story = { ...FrozenCreation, globals: { language: "en" } };

export const EditGatesActions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      page = within(canvasElement.ownerDocument.body);
    await expect(
      canvas.queryByRole("button", { name: "Mode de Evening : Intelligente" }),
    ).toBeNull();
    await expect(canvas.getByText("Intelligente")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: "Figer la collection Evening" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Modifier la collection Evening" }));
    await userEvent.click(canvas.getByRole("button", { name: "Figer la collection Evening" }));
    await expect(page.getByRole("alertdialog")).toBeVisible();
    await userEvent.click(page.getByRole("button", { name: "Annuler" }));
    await expect(page.queryByRole("alertdialog")).toBeNull();
  },
};

export const IconPaint: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    for (const name of ["Modifier la collection Evening", "Supprimer la collection Evening"]) {
      const button = c.getByRole("button", { name });
      button.blur();
      const probe = document.createElement("span");
      probe.style.color = "var(--border)";
      button.append(probe);
      expect(getComputedStyle(button).borderTopColor).toBe(getComputedStyle(probe).color);
      probe.remove();
      const box = button.getBoundingClientRect();
      await userEvent.tab();
      button.focus();
      const accent = document.createElement("span");
      accent.style.color = "var(--accent)";
      button.append(accent);
      expect(getComputedStyle(button).borderTopColor).toBe(getComputedStyle(accent).color);
      expect(getComputedStyle(button).color).toBe(getComputedStyle(accent).color);
      accent.remove();
      expect(button.getBoundingClientRect().width).toBe(box.width);
      expect(button.getBoundingClientRect().height).toBe(box.height);
    }
    canvasElement.dataset.collectionIconPaintChecked = "passed";
  },
};

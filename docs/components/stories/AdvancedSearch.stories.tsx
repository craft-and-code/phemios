import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { AdvancedSelectionView } from "../../../src/components/AdvancedSelectionView";
import { QueueAddView } from "../../../src/components/QueueAddView";
import { VisualRuleEditor } from "../../../src/components/VisualRuleEditor";
import { appendRuleSelection } from "../../../src/library/rule-selection";
import type { RuleNode, RuleProjection } from "../../../src/library/query-editor";
const schema: RuleProjection = {
  expression: '""',
  document: { version: 1, root: { kind: "all" } },
  fields: [
    { name: "title", operators: ["contains", "is"] },
    { name: "year", operators: ["eq", "gt", "gte", "lt", "lte", "between"] },
    { name: "album.rating", operators: ["eq", "gte", "lt", "between"] },
    { name: "member", operators: ["is"] },
  ],
  browse_views: ["albums", "tracks"],
};
const items = [
  {
    key: "one",
    title: "Example Artist",
    detail: "Artiste · bibliothèque",
    source: "local" as const,
    reference: "artist:example",
  },
  {
    key: "two",
    title: "Other Artist",
    detail: "Artiste · bibliothèque",
    source: "local" as const,
    reference: "artist:other",
  },
];
const meta = {
  title: "Search/AdvancedSelection",
  parameters: { layout: "fullscreen" },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Rules: Story = {
  render: () => {
    const [submissions, setSubmissions] = createSignal(0),
      [value, setValue] = createSignal<RuleNode>({ kind: "all" }),
      [selected, setSelected] = createSignal<typeof items>([]);
    const apply = (exclude: boolean) => {
      setValue(
        appendRuleSelection(
          value(),
          selected().map((item) => ({
            kind: "term",
            field: "member",
            operator: "is",
            value: item.reference,
          })),
          exclude,
        ),
      );
      setSelected([]);
    };
    return (
      <section class="page advanced-search-page">
        <h2>Recherche avancée</h2>
        <form
          onSubmit={(event) => {
            event.preventDefault();
            setSubmissions(submissions() + 1);
          }}
        >
          <AdvancedSelectionView
            selected={selected()}
            busy={false}
            disabled={false}
            error=""
            onRemove={(key) => setSelected((rows) => rows.filter((row) => row.key !== key))}
            onInclude={() => apply(false)}
            onExclude={() => apply(true)}
          >
            <QueueAddView
              title="Choisir des éléments pour la recherche"
              footer="Les éléments sélectionnés seront combinés avant inclusion ou exclusion."
              category="artists"
              query=""
              rows={items}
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
              actionLabel={(row) => `Choisir ${row.title}`}
              onAdd={(row) =>
                setSelected((rows) => [
                  ...rows.filter((item) => item.key !== row.key),
                  items.find((item) => item.key === row.key)!,
                ])
              }
            />
          </AdvancedSelectionView>
          <VisualRuleEditor value={value()} schema={schema} disabled={false} onChange={setValue} />
          <output data-submissions>{submissions()}</output>
        </form>
        <output data-rule>{JSON.stringify(value())}</output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(c.getByRole("button", { name: "Champ" })).toHaveTextContent("Titre");
    await expect(c.getByRole("combobox", { name: "Comparaison" })).toHaveTextContent("Contient");
    await expect(c.getByRole("textbox", { name: "Valeur" })).toHaveValue("");
    await userEvent.click(c.getByRole("button", { name: "Champ" }));
    await userEvent.keyboard("{Enter}");
    await userEvent.click(c.getByRole("combobox", { name: "Comparaison" }));
    await userEvent.keyboard("{Enter}");
    expect(c.queryByRole("button", { name: "Ajouter une condition" })).toBeNull();
    expect(canvasElement.querySelector("[data-rule]")).toHaveTextContent('{"kind":"all"}');
    await userEvent.click(c.getByText("Ajouter ou exclure des éléments"));
    for (const name of ["Example Artist", "Other Artist"])
      await userEvent.click(c.getByRole("button", { name: `Choisir ${name}` }));
    await userEvent.click(c.getByRole("button", { name: "Inclure la sélection" }));
    expect(canvasElement.querySelector("[data-submissions]")).toHaveTextContent("0");
    expect(canvasElement.querySelector("[data-rule]")).toHaveTextContent('"kind":"or"');
    await userEvent.click(c.getByRole("button", { name: "Choisir Example Artist" }));
    await userEvent.click(c.getByRole("button", { name: "Exclure la sélection" }));
    expect(canvasElement.querySelector("[data-rule]")).toHaveTextContent('"kind":"not"');
    const root = canvasElement.querySelector(".visual-rule")!;
    expect(root.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.advancedSelectionChecked = "passed";
  },
};

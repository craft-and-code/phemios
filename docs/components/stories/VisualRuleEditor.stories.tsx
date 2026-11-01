import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { VisualRuleEditor } from "../../../src/components/VisualRuleEditor";
import type { RuleProjection } from "../../../src/library/query-editor";
// Documents only: Aède owns parsing and compilation, exercised in core/API tests.
const schema: RuleProjection = {
  expression: "genre:Jazz AND NOT album.rating:<4",
  document: {
    version: 1,
    root: {
      kind: "and",
      children: [
        { kind: "term", field: "genre", operator: "contains", value: "Jazz" },
        { kind: "not", child: { kind: "term", field: "album.rating", operator: "lt", value: "4" } },
      ],
    },
  },
  fields: [
    { name: "genre", operators: ["contains", "is"] },
    { name: "album.rating", operators: ["eq", "lt", "gte", "between"] },
  ],
  browse_views: ["albums", "tracks"],
};
const meta = {
  title: "Collections/VisualRules",
  component: VisualRuleEditor,
  args: { value: schema.document.root, schema, disabled: false, onChange: () => {} },
  render: (args) => {
    const [value, setValue] = createSignal(args.value);
    return (
      <>
        <VisualRuleEditor {...args} value={value()} onChange={setValue} />
        <output>{JSON.stringify(value())}</output>
      </>
    );
  },
} satisfies Meta<typeof VisualRuleEditor>;
export default meta;
type Story = StoryObj<typeof meta>;
export const GroupedRule: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const values = c.getAllByRole("textbox", { name: "Valeur" });
    await expect(values[0]).toHaveValue("Jazz");
    await expect(values[1]).toHaveValue("4");
    await userEvent.clear(values[0]!);
    await userEvent.type(c.getAllByRole("textbox", { name: "Valeur" })[0]!, "Classical");
    await expect(c.getByRole("status")).toHaveTextContent('"value":"Classical"');
    await expect(c.getByRole("status")).toHaveTextContent('"kind":"not"');
    await userEvent.click(c.getByRole("combobox", { name: "Combiner les conditions" }));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", {
        name: "Au moins une condition (OU)",
      }),
    );
    await expect(c.getByRole("status")).toHaveTextContent('"kind":"or"');
    await userEvent.click(c.getByRole("button", { name: "Retirer l’exclusion" }));
    await expect(c.getByRole("status")).not.toHaveTextContent('"kind":"not"');
  },
};
export const NavigationFilters: Story = {
  args: {
    value: {
      kind: "browse",
      filters: {
        view: "albums",
        mode: "both",
        years: [1990, 2020],
        alphabet: [0, 26],
        includeUnknownYear: true,
        query: "live",
        countries: [null, "FR"],
        genres: ["Jazz, blues"],
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(c.getByRole("checkbox", { name: "Inclure les années inconnues" })).toBeChecked();
    await expect(c.getByRole("textbox", { name: "Recherche" })).toHaveValue("live");
    await expect(c.getByDisplayValue("Jazz, blues")).toBeVisible();
    await userEvent.click(c.getByRole("checkbox", { name: "Inclure les années inconnues" }));
    await expect(c.getByRole("status")).toHaveTextContent('"countries":[null,"FR"]');
    await expect(c.getByRole("status")).toHaveTextContent('"genres":["Jazz, blues"]');
  },
};

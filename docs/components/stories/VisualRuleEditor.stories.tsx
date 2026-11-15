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
    { name: "rating", operators: ["eq", "gt", "gte", "lt", "lte", "between"] },
    { name: "title", operators: ["contains", "is"] },
    { name: "genre", operators: ["contains", "is"] },
    { name: "work", operators: ["contains", "is", "mbid"] },
    { name: "album.rating", operators: ["eq", "lt", "gte", "between"] },
  ],
  browse_views: ["albums", "tracks", "rated", "tags", "composers", "label", "search"],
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
    for (const button of c.getAllByRole("button", { name: "Retirer la condition" })) {
      const fieldset = button.closest("fieldset")!;
      const bounds = fieldset.getBoundingClientRect();
      const icon = button.getBoundingClientRect();
      const firstField = fieldset.querySelector("label")!.getBoundingClientRect();
      expect(icon.top).toBeGreaterThan(bounds.top);
      expect(bounds.right - icon.right).toBeCloseTo(15);
      expect(icon.bottom).toBeLessThan(firstField.top);
      expect(button.textContent?.trim()).toBe("");
    }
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
    await userEvent.click(c.getAllByRole("button", { name: "Retirer la condition" })[0]!);
    expect(c.getByRole("status")).not.toHaveTextContent('"value":"Classical"');
    expect(c.getByRole("textbox", { name: "Valeur" })).toHaveValue("4");
    expect(c.getByRole("button", { name: "Retirer la condition" })).toBeDisabled();
    canvasElement.dataset.ruleSpacingChecked = "passed";
  },
};
export const NavigationFilters: Story = {
  args: {
    value: {
      kind: "browse",
      criteria: null,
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
    await expect(c.getByRole("searchbox", { name: "Recherche" })).toHaveValue("live");
    await expect(c.getByDisplayValue("Jazz, blues")).toBeVisible();
    await userEvent.click(c.getByRole("checkbox", { name: "Inclure les années inconnues" }));
    await expect(c.getByRole("status")).toHaveTextContent('"countries":[null,"FR"]');
    await expect(c.getByRole("status")).toHaveTextContent('"genres":["Jazz, blues"]');
    await userEvent.click(c.getByRole("button", { name: "Ajouter une condition" }));
    await userEvent.type(c.getByRole("textbox", { name: "Valeur" }), "Concert");
    await expect(c.getByRole("status")).toHaveTextContent('"criteria":{"kind":"term"');
    await expect(c.getByRole("status")).toHaveTextContent('"value":"Concert"');
    await expect(c.getByRole("status")).toHaveTextContent('"years":[1990,2020]');
    await expect(c.getByRole("status")).toHaveTextContent('"includeUnknownYear":false');
    await userEvent.click(c.getByRole("button", { name: "Retirer les conditions ajoutées" }));
    await expect(c.queryByRole("textbox", { name: "Valeur" })).not.toBeInTheDocument();
    await expect(c.getByRole("status")).toHaveTextContent('"query":"live"');
    canvasElement.dataset.browseCriteriaChecked = "passed";
  },
};

export const ChangeNavigationView: Story = {
  args: {
    value: {
      kind: "browse",
      criteria: { kind: "term", field: "title", operator: "contains", value: "Concert" },
      filters: {
        view: "rated",
        ratings: [3, 5],
        mode: "both",
        years: [1990, 2020],
        alphabet: [0, 26],
        includeUnknownYear: true,
        query: "live",
        countries: ["FR"],
        genres: ["Jazz"],
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const choose = async (name: string) => {
      await userEvent.click(c.getByRole("combobox", { name: "Vue" }));
      await userEvent.click(within(canvasElement.ownerDocument.body).getByRole("option", { name }));
    };
    const filters = () => JSON.parse(c.getByRole("status").textContent ?? "{}").filters;
    await choose("Pistes");
    expect(filters()).toEqual({
      view: "tracks",
      reverse: false,
      mode: "both",
      years: [1990, 2020],
      alphabet: [0, 26],
      includeUnknownYear: true,
      query: "live",
    });
    await choose("Étiquettes");
    expect(filters()).toMatchObject({ view: "tags", tags: [], mode: "none" });
    expect(c.queryByRole("combobox", { name: "Réglettes visibles" })).toBeNull();
    expect(c.getByRole("group", { name: "Étiquettes" })).toBeVisible();
    await choose("Compositeurs");
    expect(filters()).toMatchObject({ view: "composers", composers: [] });
    expect(filters()).not.toHaveProperty("tags");
    await choose("Notes");
    expect(filters()).toMatchObject({ view: "rated", ratings: [1, 5] });
    expect(filters()).not.toHaveProperty("composers");
    await choose("Label");
    expect(c.getByRole("textbox", { name: "Label" })).toBeVisible();
    expect(filters()).not.toHaveProperty("ratings");
    await choose("Recherche");
    expect(filters()).toMatchObject({ view: "search", result: "all", mode: "none" });
    expect(filters()).not.toHaveProperty("label");
    expect(c.getByRole("textbox", { name: "Valeur" })).toHaveValue("Concert");
    canvasElement.dataset.navigationViewChecked = "passed";
  },
};

export const MusicalSearchRule: Story = {
  args: {
    value: {
      kind: "browse",
      filters: {
        view: "search",
        result: "works",
        mode: "none",
        years: [0, 9999],
        alphabet: [0, 26],
        includeUnknownYear: true,
        query: "Suite",
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("group", { name: "Recherche globale enregistrée" })).toBeVisible();
    expect(c.getByText(/La recherche porte sur les titres des œuvres/)).toBeVisible();
    expect(c.getByRole("combobox", { name: "Résultats à inclure" })).toHaveTextContent("Œuvres");
    const field = c.getByRole("searchbox", { name: "Recherche" });
    await userEvent.clear(field);
    await userEvent.type(field, "Symphony");
    expect(c.getByRole("status")).toHaveTextContent('"result":"works"');
    expect(c.getByRole("status")).toHaveTextContent('"query":"Symphony"');
    await userEvent.click(c.getByRole("combobox", { name: "Résultats à inclure" }));
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", { name: /^Tout$/ }),
    );
    expect(c.getByRole("status")).toHaveTextContent('"result":"all"');
    expect(c.getByRole("combobox", { name: "Résultats à inclure" })).toHaveTextContent("Tout");
    expect(c.queryByText(/La recherche porte sur les titres des œuvres/)).toBeNull();
    canvasElement.dataset.musicalRuleChecked = "passed";
  },
};

export const MusicalAllRule: Story = {
  args: {
    value: {
      kind: "browse",
      filters: {
        view: "search",
        result: "music",
        mode: "none",
        years: [0, 9999],
        alphabet: [0, 26],
        includeUnknownYear: true,
        query: "Suite",
      },
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("combobox", { name: "Résultats à inclure" })).toHaveTextContent("Tout");
    const field = c.getByRole("searchbox", { name: "Recherche" });
    await userEvent.clear(field);
    await userEvent.type(field, "Suite complète");
    expect(c.getByRole("status")).toHaveTextContent('"result":"music"');
    canvasElement.dataset.musicalRuleChecked = "passed";
  },
};

export const SingleTrackRating: Story = {
  render: () => {
    const [value, setValue] = createSignal<import("../../../src/library/query-editor").RuleNode>({
      kind: "term",
      field: "title",
      operator: "contains",
      value: "",
    });
    const [submitted, setSubmitted] = createSignal("");
    return (
      <form
        onSubmit={(e) => {
          e.preventDefault();
          setSubmitted(JSON.stringify({ version: 1, root: value() }));
        }}
      >
        <VisualRuleEditor value={value()} schema={schema} disabled={false} onChange={setValue} />
        <button type="submit">Rechercher</button>
        <output>{submitted()}</output>
      </form>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const page = within(document.body);
    const trigger = c.getByRole("button", { name: "Champ" });
    await userEvent.click(trigger);
    const filter = page.getByRole("combobox", { name: "Chercher un champ" });
    await expect(filter).toHaveFocus();
    await userEvent.type(filter, "oeuvre");
    await expect(page.getByRole("option", { name: "Œuvre" })).toBeVisible();
    await userEvent.clear(filter);
    await userEvent.type(filter, "introuvable");
    await expect(page.getByText("Aucun champ trouvé")).toBeVisible();
    await userEvent.keyboard("{Escape}");
    await expect(trigger).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    const reopened = page.getByRole("combobox", { name: "Chercher un champ" });
    await expect(reopened).toHaveValue("");
    await userEvent.type(reopened, "nôte piste");
    await expect(page.getAllByRole("option")).toHaveLength(1);
    await expect(page.getByRole("option", { name: "Note de la piste" })).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await expect(trigger).toHaveFocus();
    await userEvent.type(c.getByRole("textbox", { name: "Valeur" }), "1");
    await userEvent.click(trigger);
    await userEvent.type(page.getByRole("combobox", { name: "Chercher un champ" }), "note piste");
    await userEvent.keyboard("{Enter}");
    await expect(c.getByRole("textbox", { name: "Valeur" })).toHaveValue("1");
    expect(c.getByRole("status")).toHaveTextContent(/^$/);
    await userEvent.click(c.getByRole("button", { name: "Rechercher" }));
    expect(JSON.parse(c.getByRole("status").textContent!)).toEqual({
      version: 1,
      root: { kind: "term", field: "rating", operator: "eq", value: "1" },
    });
    await userEvent.click(trigger);
    await userEvent.type(page.getByRole("combobox", { name: "Chercher un champ" }), "oeuvre");
    await userEvent.keyboard("{Enter}");
    await userEvent.click(c.getByRole("combobox", { name: "Comparaison" }));
    await userEvent.click(page.getByRole("option", { name: "Identifiant MusicBrainz exact" }));
    const id = "11111111-2222-4333-8444-555555555555";
    await userEvent.type(c.getByRole("textbox", { name: "Valeur" }), id);
    await userEvent.click(c.getByRole("button", { name: "Rechercher" }));
    expect(JSON.parse(c.getByRole("status").textContent!)).toEqual({
      version: 1,
      root: { kind: "term", field: "work", operator: "mbid", value: id },
    });
    canvasElement.dataset.singleTrackRatingChecked = "passed";
  },
};

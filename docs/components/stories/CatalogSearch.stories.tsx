import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, For } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import type { Section } from "../../../src/navigation/routes";
import { CatalogSearch } from "../../../src/components/CatalogSearch";
const meta = {
  title: "Controls/CatalogSearch",
  component: CatalogSearch,
  args: { value: "", onInput: () => {} },
  render: () => {
    const [scope, setScope] = createSignal<Section>("albums"),
      [value, setValue] = createSignal(""),
      [submitted, setSubmitted] = createSignal("");
    return (
      <>
        <CatalogSearch value={value()} onInput={setValue} onSearch={setSubmitted} />
        <div class="component-controls">
          <For each={["albums", "tags", "radio", "playback"] as const}>
            {(name) => <button onClick={() => setScope(name)}>{name}</button>}
          </For>
        </div>
        <output aria-label="Origin">{scope()}</output>
        <output aria-label="Submitted">{submitted()}</output>
      </>
    );
  },
} satisfies Meta<typeof CatalogSearch>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ContextAndRetainedQueries: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const input = c.getByRole("searchbox", { name: "Rechercher dans toutes les sources" });
    await userEvent.type(input, "Morning");
    await userEvent.click(c.getByRole("button", { name: "radio" }));
    expect(input).toBeEnabled();
    expect(input).toHaveValue("Morning");
    expect(c.getByLabelText("Submitted")).toHaveTextContent("");
    expect(c.queryByRole("button", { name: "Lancer la recherche" })).toBeNull();
    await userEvent.click(input);
    await userEvent.keyboard("{Enter}");
    expect(c.getByLabelText("Submitted")).toHaveTextContent("Morning");
    expect(c.getByRole("link", { name: "Recherche avancée" })).toHaveAttribute(
      "href",
      "#/advanced-search",
    );
    canvasElement.dataset.globalHeaderChecked = "passed";
  },
};

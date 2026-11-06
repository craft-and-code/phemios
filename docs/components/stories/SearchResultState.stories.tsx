import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { PageLoader } from "../../../src/components/PageLoader";
import { EmptyState } from "../../../src/components/EmptyState";
function Scene() {
  const [busy, setBusy] = createSignal(true);
  return (
    <main style={{ height: "640px", width: "100%" }}>
      <section class="page result-page global-search-page">
        <h1>Recherche</h1>
        <p>Résultats pour « Horizons »</p>
        <button onClick={() => setBusy(!busy())}>Changer l’état</button>
        <section class="global-search-group">
          <h2>Radios</h2>
          <Show when={busy()} fallback={<EmptyState icon="search">Aucun résultat.</EmptyState>}>
            <PageLoader result />
          </Show>
        </section>
      </section>
    </main>
  );
}
const meta = {
  title: "Foundation/SearchResultState",
  component: Scene,
  render: () => <Scene />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Position: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      spinner = canvasElement.querySelector(".page-loader .spinner")!.getBoundingClientRect();
    await userEvent.click(c.getByRole("button", { name: "Changer l’état" }));
    const empty = canvasElement.querySelector(".empty-state > svg")!.getBoundingClientRect();
    expect(Math.abs(spinner.top + spinner.height / 2 - empty.top - empty.height / 2)).toBeLessThan(
      1,
    );
    expect(Math.abs(spinner.left + spinner.width / 2 - empty.left - empty.width / 2)).toBeLessThan(
      1,
    );
    expect(empty.top).toBeGreaterThan(
      canvasElement.querySelector("h2")!.getBoundingClientRect().bottom + 30,
    );
    canvasElement.dataset.searchResultStateChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Position,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

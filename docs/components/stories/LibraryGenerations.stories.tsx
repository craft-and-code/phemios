import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal } from "solid-js";
import { LibraryGenerations } from "../../../src/components/LibraryGenerations";
const meta = {
  title: "Data/LibraryGenerations",
  component: LibraryGenerations,
  args: {
    enabled: true,
    reserved: false,
    cancellable: false,
    onStart: () => {},
    onCancel: () => {},
  },
} satisfies Meta<typeof LibraryGenerations>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Ready: Story = {};
export const NoAccount: Story = { args: { enabled: false } };
export const AllRunning: Story = { args: { reserved: true, action: "all", cancellable: true } };
export const SerialAdmission: Story = {
  render: (args) => {
    const [action, setAction] = createSignal<"m3u" | undefined>();
    return (
      <LibraryGenerations
        {...args}
        reserved={!!action()}
        action={action()}
        cancellable={!!action()}
        onStart={() => setAction("m3u")}
        onCancel={() => setAction(undefined)}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Listes M3U" }));
    const dialog = within(document.body).getByRole("alertdialog");
    expect(within(dialog).queryByRole("checkbox")).toBeNull();
    await userEvent.click(within(dialog).getByRole("button", { name: "Enregistrer" }));
    expect(canvasElement.querySelectorAll(".spinner")).toHaveLength(1);
    for (const button of canvasElement.querySelectorAll(".action-button"))
      expect(button).toBeDisabled();
    const busy = canvas.getByRole("button", { name: "Listes M3U" });
    expect(busy).toHaveAttribute("aria-busy", "true");
    await userEvent.click(canvas.getByRole("button", { name: "Arrêter les générations" }));
    expect(canvasElement.querySelectorAll(".spinner")).toHaveLength(0);
    expect(canvas.getByRole("button", { name: "Tout lancer" })).toBeEnabled();
    canvasElement.dataset.generationScopeChecked = "passed";
  },
};

export const AllDestinations: Story = {
  render: (args) => {
    const [result, setResult] = createSignal("");
    return (
      <>
        <LibraryGenerations
          {...args}
          onStart={(steps, scope) => setResult(JSON.stringify({ steps, scope }))}
        />
        <output data-testid="generation">{result()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(c.getByRole("button", { name: "Tout lancer" }));
    let d = within(document.body).getByRole("alertdialog");
    expect(c.getByTestId("generation")).toHaveTextContent("");
    await userEvent.click(within(d).getByRole("button", { name: "Annuler" }));
    expect(c.getByTestId("generation")).toHaveTextContent("");
    await userEvent.click(c.getByRole("button", { name: "Tout lancer" }));
    d = within(document.body).getByRole("alertdialog");
    await userEvent.click(within(d).getByRole("button", { name: "Enregistrer" }));
    expect(c.getByTestId("generation")).toHaveTextContent('"scope":"album"');
    expect(c.getByTestId("generation")).toHaveTextContent('"m3u"');
    canvasElement.dataset.allM3uChecked = "passed";
  },
};

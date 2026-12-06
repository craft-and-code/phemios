import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { LibraryConnectionPrompt } from "../../../src/components/LibraryConnectionPrompt";
import { t } from "../../../src/i18n";

const meta = {
  title: "Shell/LibraryConnectionPrompt",
  component: LibraryConnectionPrompt,
} satisfies Meta<typeof LibraryConnectionPrompt>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Configure: Story = {
  render: () => {
    const [count, setCount] = createSignal(0);
    return (
      <>
        <LibraryConnectionPrompt onConfigure={() => setCount((value) => value + 1)} />
        <output aria-label="Configuration requests">{count()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const text = canvas.getByText(
      t("Connectez votre serveur Aède pour synchroniser la bibliothèque."),
    );
    const button = canvas.getByRole("button", { name: t("Configurer la connexion") });
    const message = text.getBoundingClientRect(),
      action = button.getBoundingClientRect();
    expect(message.bottom).toBeLessThan(action.top);
    expect(action.left).toBeGreaterThanOrEqual(0);
    expect(action.right).toBeLessThanOrEqual(window.innerWidth);
    expect(Math.abs(message.left - action.left)).toBeLessThan(1);
    await userEvent.click(button);
    expect(canvas.getByLabelText("Configuration requests")).toHaveTextContent("1");
  },
};

import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { SessionIdleSettings } from "../../../src/components/SessionIdleSettings";
import { createSignal } from "solid-js";
function Demo() {
  const [minutes, setMinutes] = createSignal(30);
  const session = { minutes, setMinutes, error: () => "", activity: () => {} };
  return (
    <div class="settings-card" style={{ width: "min(480px, 100%)" }}>
      <h2>Comptes Aède</h2>
      <SessionIdleSettings session={session} />
    </div>
  );
}
const meta = { title: "Settings/SessionIdle", component: Demo } satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Preference: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      choice = c.getByRole("combobox", { name: "Délai de déconnexion automatique" });
    expect(choice).toHaveTextContent("30 minutes");
    await userEvent.click(choice);
    await userEvent.click(within(document.body).getByRole("option", { name: "Jamais" }));
    expect(choice).toHaveTextContent("Jamais");
    expect(choice).toHaveFocus();
    const card = canvasElement.querySelector<HTMLElement>(".settings-card")!;
    expect(card.scrollWidth).toBeLessThanOrEqual(card.clientWidth + 1);
  },
};

import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { AccountAccessState } from "../../../src/components/AccountAccessState";
const meta = { title: "Accounts/AccessState", component: AccountAccessState } satisfies Meta<
  typeof AccountAccessState
>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Expired: Story = {
  args: { error: "Session absente ou expirée. Reconnectez-vous." },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Session absente ou expirée. Reconnectez-vous.")).toBeVisible();
    expect(c.getByRole("link", { name: "Connexion et bibliothèques" })).toHaveAttribute(
      "href",
      "#/settings",
    );
    expect(c.queryByText("Accès indisponible pour ce compte.")).toBeNull();
  },
};
export const Restricted: Story = { args: {} };
export const Checking: Story = { args: { pending: true } };

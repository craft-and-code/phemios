import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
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

export const SignedOut: Story = {
  args: { anonymous: true, pending: true, onConnect: fn() },
  play: async ({ canvasElement, args }) => {
    const c = within(canvasElement);
    const button = c.getByRole("button", { name: "Connexion" });
    expect(button).toBeEnabled();
    expect(c.queryByText("Accès indisponible pour ce compte.")).toBeNull();
    expect(button.getBoundingClientRect().height).toBeGreaterThanOrEqual(28);
    await userEvent.click(button);
    expect(args.onConnect).toHaveBeenCalledOnce();
  },
};

export const Restoring: Story = {
  args: { restoring: true, pending: true, onConnect: fn() },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryAllByRole("button")).toHaveLength(0);
    expect(c.queryAllByRole("link")).toHaveLength(0);
    expect(c.queryByText("Accès indisponible pour ce compte.")).toBeNull();
  },
};

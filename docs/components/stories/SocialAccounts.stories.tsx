import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { SocialAccountsView } from "../../../src/components/SocialAccountsView";
const meta = {
  title: "Settings/SocialAccounts",
  component: SocialAccountsView,
  args: { onOpen: async () => {} },
} satisfies Meta<typeof SocialAccountsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const BrowserSessions: Story = {
  render: () => {
    const [url, setUrl] = createSignal("");
    return (
      <>
        <SocialAccountsView
          onOpen={async (value) => {
            setUrl(value);
          }}
        />
        <output data-testid="url">{url()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("textbox")).toBeNull();
    for (const [network, url] of [
      ["X", "https://x.com/"],
      ["Facebook", "https://www.facebook.com/"],
      ["TikTok", "https://www.tiktok.com/"],
    ]) {
      await userEvent.click(c.getByRole("button", { name: `Ouvrir ${network}` }));
      await waitFor(() => expect(c.getByTestId("url")).toHaveTextContent(url!));
    }
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.socialAccountsChecked = "passed";
  },
};

export const CloudinarySettings: Story = {
  render: () => {
    const [settings, setSettings] = createSignal<{ cloud: string; preset: string }>();
    return (
      <SocialAccountsView
        onOpen={async () => {}}
        cloudinary={settings()}
        onCloudinary={setSettings}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(c.getByRole("textbox", { name: "Cloud name" }), "example-cloud");
    await userEvent.type(c.getByRole("textbox", { name: "Preset non signé" }), "public_png");
    await userEvent.click(c.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(c.getByRole("button", { name: "Retirer" })).toBeEnabled());
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.cloudinarySettingsChecked = "passed";
  },
};

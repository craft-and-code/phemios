import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { HomeHeaderAvatarView } from "../../../src/components/HomeHeaderAvatarView";
import { BrandWordmark } from "../../../src/components/BrandWordmark";
import { CatalogSearch } from "../../../src/components/CatalogSearch";
import { Icon } from "../../../src/components/Icon";
const meta = {
  title: "Home/HeaderAvatar",
  component: HomeHeaderAvatarView,
  args: { name: "Camille Martin", active: true },
  render: (args) => {
    const [name, setName] = createSignal(args.name);
    return (
      <>
        <header class="topbar home-header-story">
          <button type="button" class="icon-button" aria-label="Navigation">
            <Icon name="menu" />
          </button>
          <a class="wordmark" href="#/home">
            <BrandWordmark />
          </a>
          <CatalogSearch section="home" value="" onInput={() => {}} />
          <a class="server-button settings-button" href="#/settings" aria-label="Paramètres">
            <Icon name="gear" />
          </a>
          <HomeHeaderAvatarView {...args} name={name()} identity={name()} />
        </header>
        <button type="button" onClick={() => setName("Robin Durand")}>
          Changer de compte de démonstration
        </button>
      </>
    );
  },
} satisfies Meta<typeof HomeHeaderAvatarView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AccountShortcut: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      avatar = c.getByRole("link", { name: "Accueil" });
    expect(avatar).toHaveAttribute("href", "#/home");
    const box = avatar.getBoundingClientRect(),
      settings = c.getByRole("link", { name: "Paramètres" }).getBoundingClientRect();
    expect(box.width).toBe(box.height);
    expect(getComputedStyle(avatar).borderRadius).toBe("50%");
    expect(box.left).toBeGreaterThan(settings.right);
    expect(Math.abs(box.top + box.height / 2 - settings.top - settings.height / 2)).toBeLessThan(1);
    expect(avatar).toHaveTextContent("CM");
    await userEvent.click(c.getByRole("button", { name: "Changer de compte de démonstration" }));
    expect(avatar).toHaveTextContent("RD");
    expect(avatar).not.toHaveTextContent("CM");
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    canvasElement.dataset.homeHeaderChecked = "passed";
  },
};

export const UnnamedAccount: Story = {
  args: { name: "" },
  play: ({ canvasElement }) => {
    const avatar = within(canvasElement).getByRole("link", { name: "Accueil" });
    expect(avatar.querySelector(".lucide-user-round")).not.toBeNull();
    expect(avatar.querySelector(".lucide-users")).toBeNull();
    canvasElement.dataset.homeHeaderChecked = "passed";
  },
};

export const SingleInitial: Story = {
  args: { name: "P" },
  play: ({ canvasElement }) => {
    const circle = within(canvasElement).getByRole("link", { name: "Accueil" }),
      initials = circle.querySelector<HTMLElement>(".avatar-initials")!;
    expect(initials).toHaveTextContent("P");
    expect(Math.abs(initials.getBoundingClientRect().width - circle.clientWidth)).toBeLessThan(1);
    expect(Math.abs(initials.getBoundingClientRect().height - circle.clientHeight)).toBeLessThan(1);
    canvasElement.dataset.homeHeaderChecked = "passed";
  },
};

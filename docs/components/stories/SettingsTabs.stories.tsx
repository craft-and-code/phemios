import { createSignal } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { SettingsTabs } from "../../../src/components/SettingsTabs";

const items = [
  { id: "libraries", label: "Bibliothèques", icon: "library" },
  { id: "services", label: "Sources externes", icon: "globe" },
  { id: "accounts", label: "Comptes", icon: "users" },
  { id: "parental", label: "Contrôle parental", icon: "lock" },
  { id: "aede", label: "Aède", icon: "terminal" },
  { id: "playback", label: "Lecture", icon: "play" },
  { id: "about", label: "À propos", icon: "help" },
];

const meta = {
  title: "Settings/Tabs",
  render: () => {
    const [active, setActive] = createSignal("libraries");
    const [visits, setVisits] = createSignal(0);
    return (
      <section class="settings-page" style={{ "max-inline-size": "350px" }}>
        <SettingsTabs
          items={items}
          active={active()}
          panelId="demo-settings-panel"
          onActivate={(id) => {
            setVisits((count) => count + 1);
            setActive(id);
          }}
        />
        <div
          id="demo-settings-panel"
          role="tabpanel"
          aria-labelledby={`settings-tab-${active()}`}
          data-panel-visits={visits()}
        >
          <button type="button">Action de l’onglet</button>
        </div>
      </section>
    );
  },
} satisfies Meta;
export default meta;

export const KeyboardActivation: StoryObj<typeof meta> = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      tablist = canvas.getByRole("tablist"),
      first = canvas.getByRole("tab", { name: "Bibliothèques" }),
      last = canvas.getByRole("tab", { name: "À propos" }),
      panel = canvas.getByRole("tabpanel");
    const scrollTop = window.scrollY;
    await waitFor(() => expect(first).toHaveFocus());
    const second = canvas.getByRole("tab", { name: "Sources externes" });
    await userEvent.keyboard("{ArrowRight}");
    expect(second).toHaveFocus();
    expect(second).toHaveAttribute("aria-selected", "true");
    expect(panel).toHaveAccessibleName("Sources externes");
    await userEvent.keyboard("{ArrowLeft}");
    expect(first).toHaveFocus();
    expect(first).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{End}");
    expect(last).toHaveFocus();
    expect(first).toHaveAttribute("aria-selected", "false");
    expect(last).toHaveAttribute("aria-selected", "true");
    expect(panel).toHaveAttribute("data-panel-visits", "3");
    await new Promise<void>((done) => requestAnimationFrame(() => done()));
    expect(tablist.scrollLeft).toBeGreaterThan(0);
    expect(last.getBoundingClientRect().right).toBeLessThanOrEqual(
      tablist.getBoundingClientRect().right + 1,
    );
    expect(window.scrollY).toBe(scrollTop);
    await userEvent.keyboard("{Enter}");
    expect(last).toHaveAttribute("aria-selected", "true");
    expect(panel).toHaveAttribute("data-panel-visits", "3");
    expect(panel).toHaveAccessibleName("À propos");
    await userEvent.keyboard("{Home}");
    expect(first).toHaveFocus();
    expect(last).toHaveAttribute("aria-selected", "false");
    await userEvent.tab();
    expect(canvas.getByRole("button", { name: "Action de l’onglet" })).toHaveFocus();
    await userEvent.tab({ shift: true });
    expect(first).toHaveFocus();
    canvasElement.dataset.settingsTabsChecked = "passed";
  },
};

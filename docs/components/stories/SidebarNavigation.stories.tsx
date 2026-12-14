import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { SidebarNavigation } from "../../../src/components/SidebarNavigation";

const meta = { title: "Shell/SidebarNavigation" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const RememberSections: Story = {
  render: () => {
    const [mounted, setMounted] = createSignal(true);
    const [saved, setSaved] = createSignal<string | null>(null);
    return (
      <>
        <output hidden data-testid="folded-state">
          {saved()?.includes("heading:library") ? "Plié" : "Déplié"}
        </output>
        <button type="button" onClick={() => setMounted(!mounted())}>
          Afficher ou masquer le menu
        </button>
        <Show when={mounted()}>
          <aside class="sidebar" style={{ width: "230px" }}>
            <SidebarNavigation
              current="albums"
              storage={{
                getItem: () => saved(),
                setItem: (_key, raw) => {
                  setSaved(raw);
                },
              }}
              items={[
                { id: "heading:library", kind: "heading", label: "Bibliothèque", symbol: "menu" },
                { id: "albums", kind: "section", label: "Albums", symbol: "album" },
                { id: "heading:personal", kind: "heading", label: "Votre musique", symbol: "menu" },
                { id: "favourites", kind: "section", label: "Favoris", symbol: "heart" },
              ]}
            />
          </aside>
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = () => canvas.getByText("Bibliothèque", { exact: true }).closest("summary")!;
    expect(canvas.getByRole("link", { name: "Albums" })).toHaveAttribute("aria-current", "page");
    await userEvent.click(heading());
    expect(heading().parentElement).not.toHaveAttribute("open");
    expect(canvas.getByText("Albums")).not.toBeVisible();
    await waitFor(() => expect(canvas.getByTestId("folded-state")).toHaveTextContent("Plié"));
    expect(canvas.getByRole("link", { name: "Favoris" })).toBeVisible();
    const toggle = canvas.getByRole("button", { name: "Afficher ou masquer le menu" });
    await userEvent.click(toggle);
    await userEvent.click(toggle);
    expect(heading().parentElement).not.toHaveAttribute("open");
    await userEvent.click(heading());
    expect(canvas.getByRole("link", { name: "Albums" })).toBeVisible();
    canvasElement.dataset.sidebarChecked = "passed";
  },
};

export const FullHeight: Story = {
  render: () => (
    <aside class="sidebar" style={{ width: "230px", height: "360px" }}>
      <SidebarNavigation
        storage={{ getItem: () => null, setItem: () => {} }}
        items={Array.from({ length: 20 }, (_, index) => ({
          id: `collection:${index.toString(16).padStart(16, "0")}` as const,
          kind: "collection" as const,
          label: `Entrée ${index + 1}`,
          symbol: "album",
        }))}
      />
    </aside>
  ),
  play: async ({ canvasElement }) => {
    const sidebar = canvasElement.querySelector<HTMLElement>(".sidebar")!;
    const nav = within(canvasElement).getByRole("navigation", { name: "Navigation principale" });
    const frame = sidebar.getBoundingClientRect(),
      bounds = nav.getBoundingClientRect();
    expect(Math.abs(bounds.right - (frame.right - 1))).toBeLessThan(1);
    expect(Math.abs(bounds.top - frame.top)).toBeLessThan(1);
    expect(Math.abs(bounds.bottom - frame.bottom)).toBeLessThan(1);
    expect(nav.scrollHeight).toBeGreaterThan(nav.clientHeight);
    nav.scrollTop = nav.scrollHeight;
    const last = within(nav).getByRole("link", { name: "Entrée 20" }).getBoundingClientRect();
    expect(bounds.bottom - last.bottom).toBeGreaterThanOrEqual(8);
    expect(bounds.bottom - last.bottom).toBeLessThanOrEqual(13);
    canvasElement.dataset.sidebarFullHeightChecked = "passed";
  },
};

/** The final selected entry clears the player separator without shortening the scrollbar. */
export const LastEntryClearance: Story = {
  render: () => (
    <aside
      class="sidebar"
      style={{ width: "230px", height: "240px", "border-bottom": "1px solid var(--border)" }}
    >
      <SidebarNavigation
        current="players"
        storage={{ getItem: () => null, setItem: () => {} }}
        items={[
          ...Array.from({ length: 8 }, (_, index) => ({
            id: `collection:${index.toString(16).padStart(16, "0")}` as const,
            kind: "collection" as const,
            label: `Entrée ${index + 1}`,
            symbol: "album",
          })),
          { id: "players", kind: "section", label: "Lecteurs externes", symbol: "drive" },
        ]}
      />
    </aside>
  ),
  play: async ({ canvasElement }) => {
    const nav = within(canvasElement).getByRole("navigation", { name: "Navigation principale" });
    nav.scrollTop = nav.scrollHeight;
    const last = within(nav).getByRole("link", { name: "Lecteurs externes" });
    expect(last).toHaveAttribute("aria-current", "page");
    const gap = nav.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom;
    expect(gap).toBeGreaterThanOrEqual(8);
    expect(gap).toBeLessThanOrEqual(13);
    canvasElement.dataset.lastEntryClearanceChecked = "passed";
  },
};

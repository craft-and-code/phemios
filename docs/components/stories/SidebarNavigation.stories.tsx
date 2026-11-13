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

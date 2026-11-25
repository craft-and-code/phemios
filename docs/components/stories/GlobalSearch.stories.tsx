import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createMemo, createSignal } from "solid-js";
import { expect, within, userEvent, waitFor } from "storybook/test";
import { GlobalSearchResults } from "../../../src/components/GlobalSearchResults";
import { CoverFavouriteButton } from "../../../src/components/CoverFavouriteButton";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import type { GlobalReply, GlobalKind } from "../../../src/library/global-search";
import { t } from "../../../src/i18n";
const hit = (source: string) => ({
  reference: `artist:@phemios/${source}/horizons`,
  title: "Les horizons",
  detail: "France",
  release: null,
});
function Scene() {
  const [kind, setKind] = createSignal<GlobalKind | "all">("all"),
    [plays, setPlays] = createSignal(""),
    [favourites, setFavourites] = createSignal<string[]>([]),
    [publication, setPublication] = createSignal(false);
  const data = createMemo<GlobalReply>(() => ({
    errors: [],
    sources: [
      {
        source: "local",
        groups: {
          artists: {
            items: Array.from({ length: kind() === "all" ? 8 : 50 }, (_, n) => ({
              ...hit("local"),
              reference: `artist:@phemios/local/horizons-${n}`,
              title: n ? `Les horizons ${n}` : "Les horizons",
              detail: publication() ? "France · Discographie" : "France",
            })),
            total: 60,
            offset: 0,
            limit: kind() === "all" ? 8 : 50,
          },
        },
      },
      {
        source: "server",
        groups: {
          artists: {
            items: [hit("server")],
            total: 1,
            offset: 0,
            limit: kind() === "all" ? 8 : 50,
          },
        },
      },
    ],
  }));
  return (
    <section class="global-search-page">
      <button onClick={() => setPublication(true)}>Simuler une actualisation</button>
      <div
        id="story-search-viewport"
        tabindex="0"
        style={{ "overflow-y": "auto", height: "420px" }}
      >
        <GlobalSearchResults
          reply={data()}
          kind={kind()}
          busy={false}
          onKind={setKind}
          onPage={() => {}}
          artwork={(_, item) => (
            <div class="artwork">
              <span>{item.title}</span>
            </div>
          )}
          actions={(_, item) => (
            <>
              <CoverFavouriteButton
                title={item.title}
                selected={favourites().includes(item.reference!)}
                onToggle={(selected) => {
                  setFavourites((old) =>
                    selected
                      ? [...old, item.reference!]
                      : old.filter((ref) => ref !== item.reference),
                  );
                }}
              />
              <CoverPlayView
                title={item.title}
                reference={item.reference!}
                onPlay={async () => {
                  setPlays(item.reference!);
                }}
              />
            </>
          )}
        />
      </div>
      <output aria-label="Played">{plays()}</output>
      <output aria-label="Favoris">{favourites().join(", ")}</output>
    </section>
  );
}
const meta = {
  title: "Library/GlobalSearch",
  component: Scene,
  render: () => <Scene />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Sources: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const links = c.getAllByRole("link", { name: /Les horizons/ });
    expect(links).toHaveLength(18);
    expect(new Set(links.map((link) => link.getAttribute("href"))).size).toBe(9);
    const play = c.getAllByRole("button", { name: t("Lire {0}", "Les horizons") });
    await userEvent.click(play[1]!);
    expect(c.getByLabelText("Played")).toHaveTextContent("artist:@phemios/server/horizons");
    await userEvent.click(c.getByRole("button", { name: t("Voir tous les résultats") }));
    expect(c.getByRole("heading", { name: t("Artistes") })).toBeVisible();
    const viewport = canvasElement.querySelector<HTMLElement>("#story-search-viewport")!;
    const row = c.getAllByRole("link", { name: "Les horizons 20" })[0]!;
    row.focus();
    const before = viewport.scrollTop;
    expect(before).toBeGreaterThan(100);
    c.getByRole("button", { name: "Simuler une actualisation" }).click();
    expect(c.getAllByRole("link", { name: "Les horizons 20" })[0]).toBe(row);
    expect(document.activeElement).toBe(row);
    expect(viewport.scrollTop).toBe(before);
    expect(c.getAllByText("France · Discographie")[0]).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.globalResultsChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Sources,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const Favourites: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const hearts = canvas.getAllByRole("button", { name: "Ajouter Les horizons aux favoris" });
    expect(hearts).toHaveLength(2);
    await userEvent.click(hearts[1]!);
    await waitFor(() =>
      expect(canvas.getByLabelText("Favoris")).toHaveTextContent("artist:@phemios/server/horizons"),
    );
    const remove = canvas.getByRole("button", { name: "Retirer Les horizons des favoris" });
    expect(remove).toHaveAttribute("aria-pressed", "true");
    const cover = remove.closest(".album-cover")!.getBoundingClientRect(),
      heart = remove.getBoundingClientRect();
    expect(heart.left).toBeGreaterThanOrEqual(cover.left);
    expect(heart.right).toBeLessThanOrEqual(cover.right);
    expect(heart.bottom).toBeLessThanOrEqual(cover.bottom);
    expect(getComputedStyle(remove).opacity).toBe("1");
    expect(canvas.getByLabelText("Played").textContent).toBe("");
    await userEvent.click(remove);
    await waitFor(() => expect(canvas.getByLabelText("Favoris").textContent).toBe(""));
    expect(
      canvas.getAllByRole("button", { name: "Ajouter Les horizons aux favoris" }),
    ).toHaveLength(2);
    canvasElement.dataset.searchFavouritesChecked = "passed";
  },
};

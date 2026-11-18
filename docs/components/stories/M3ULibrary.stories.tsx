import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { M3UGallery } from "../../../src/components/M3UGallery";
import { M3UPreview } from "../../../src/components/M3UPreview";
import { M3UToolbar } from "../../../src/components/M3UToolbar";
import { M3USearchForm } from "../../../src/components/M3USearchForm";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { QueueAppendView } from "../../../src/components/QueueAppendView";
import { DownloadButton } from "../../../src/components/DownloadButton";
import { Icon } from "../../../src/components/Icon";
import type { M3URow } from "../../../src/library/m3u-files";
const covers = ["#36504d", "#775445", "#464c72", "#71663b"].map(
  (color, n) =>
    "data:image/svg+xml," +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="${color}"/><circle cx="100" cy="100" r="68" fill="none" stroke="#d6dbbf"/><text x="100" y="110" text-anchor="middle" fill="white" font-family="sans-serif" font-size="22">SON ${n + 1}</text></svg>`,
    ),
);
const rows: M3URow[] = ["Horizons", "Deux albums", "Trois rencontres", "Quatre saisons"].map(
  (name, n) => ({
    id: String(n),
    name,
    path: `/Musique/${name}/Sélection.m3u`,
    track_count: n === 0 ? null : 12 + n,
    artwork: { albums: Array.from({ length: n + 1 }, (_, i) => String(i)), album_count: n + 1 },
  }),
);
function Scene() {
  const [selected, select] = createSignal<M3URow>(),
    [played, setPlayed] = createSignal("");
  const [draft, setDraft] = createSignal("");
  const [submitted, setSubmitted] = createSignal("");
  const pictures = (row: M3URow) => row.artwork?.albums.map((n) => covers[Number(n)]);
  const actions = (row: M3URow) => (
    <>
      <QueueAppendView reference={row.id} title={row.name} onAppend={async () => 1} />
      <DownloadButton label={`Télécharger ${row.name}`} onClick={async () => true} />
      <CoverPlayView
        title={row.name}
        reference={row.id}
        variant="row"
        onPlay={async () => {
          setPlayed(row.id);
        }}
      />
    </>
  );
  return (
    <main
      class="static-content"
      style={{ height: "740px", width: "100%" }}
      data-submitted-query={submitted()}
    >
      <section class="page result-page m3u-page">
        <M3UToolbar
          kind="files"
          onChoose={() => {}}
          total={rows.length}
          refresh={
            <button class="icon-button" aria-label="Actualiser">
              <Icon name="refresh" />
            </button>
          }
          navigation={
            <Show when={selected()}>
              <button onClick={() => select(undefined)}>Retour</button>
            </Show>
          }
        />
        <Show when={!selected()}>
          <M3USearchForm
            draft={draft()}
            onDraft={setDraft}
            onSearch={() => setSubmitted(draft().trim())}
          />
        </Show>
        <div class="m3u-results">
          <Show
            when={selected()}
            fallback={
              <M3UGallery
                rows={rows}
                source="Bibliothèque locale"
                covers={pictures}
                onOpen={select}
                actions={actions}
              />
            }
          >
            {(row) => (
              <M3UPreview
                name={row().name}
                path={row().path}
                titles={["Première rencontre", "Au fil du temps", "Les horizons"]}
                covers={pictures(row())}
                source="Bibliothèque locale"
                actions={actions(row())}
              />
            )}
          </Show>
        </div>
        <output aria-label="Played">{played()}</output>
      </section>
    </main>
  );
}
const meta = {
  title: "Library/M3ULibrary",
  component: Scene,
  render: () => <Scene />,
} satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Gallery: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const cards = canvasElement.querySelectorAll(".m3u-gallery-card");
    expect(cards).toHaveLength(4);
    const results = canvasElement.querySelector<HTMLElement>(".m3u-results")!;
    const toolbar = canvasElement.querySelector(".m3u-toolbar")!.getBoundingClientRect();
    expect(results.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      canvasElement.querySelector("main")!.getBoundingClientRect().bottom + 1,
    );
    expect(results.scrollHeight).toBeGreaterThan(results.clientHeight + 20);
    results.scrollTop = results.scrollHeight;
    expect(results.scrollTop).toBeGreaterThan(20);
    expect(canvasElement.querySelector(".m3u-toolbar")!.getBoundingClientRect().top).toBe(
      toolbar.top,
    );
    results.scrollTop = 0;
    for (const card of cards) {
      const art = card.querySelector(".playlist-artwork")!.getBoundingClientRect();
      expect(Math.abs(art.height - art.width)).toBeLessThan(1);
      expect(art.width).toBeGreaterThan(150);
      const buttons = [...card.querySelectorAll(".m3u-gallery-actions button")].map((el) =>
        el.getBoundingClientRect(),
      );
      expect(buttons).toHaveLength(3);
      for (const button of buttons) {
        expect(Math.abs(button.height - buttons[0]!.height)).toBeLessThan(1);
        expect(Math.abs(button.top - buttons[0]!.top)).toBeLessThan(1);
      }
    }
    expect(cards[0]!.textContent).not.toContain("0 pistes");
    await userEvent.click(c.getByRole("button", { name: "Consulter Horizons" }));
    expect(canvasElement.querySelector(".m3u-gallery")).toBeNull();
    expect(c.getByLabelText("Played")).toHaveTextContent("");
    expect(c.getByRole("list", { name: "Horizons" })).toHaveTextContent("Première rencontre");
    await userEvent.click(c.getByRole("button", { name: "Retour" }));
    await userEvent.click(c.getByRole("button", { name: "Lire Deux albums" }));
    expect(c.getByLabelText("Played")).toHaveTextContent("1");
    expect(canvasElement.querySelector(".m3u-detail-view")).toBeNull();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.m3uGalleryChecked = "passed";
  },
};
export const Narrow = {
  ...Gallery,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
} satisfies Story;
export const Compact: Story = {
  decorators: [
    (Story) => (
      <div style={{ width: "200px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const results = canvasElement.querySelector<HTMLElement>(".m3u-results")!;
    const form = canvasElement.querySelector<HTMLFormElement>(".m3u-filter")!;
    expect(form.scrollWidth).toBeLessThanOrEqual(form.clientWidth + 1);
    const checkActions = (parent: HTMLElement) => {
      const { left, right } = parent.getBoundingClientRect();
      const actions = parent.querySelectorAll(".m3u-gallery-actions button");
      expect(actions).toHaveLength(3);
      for (const action of actions) {
        const rect = action.getBoundingClientRect();
        expect(rect.left).toBeGreaterThanOrEqual(left - 1);
        expect(rect.right).toBeLessThanOrEqual(right + 1);
      }
      expect(results.scrollWidth).toBeLessThanOrEqual(results.clientWidth + 1);
    };
    checkActions(results.querySelector<HTMLElement>(".m3u-gallery-card")!);
    await userEvent.click(c.getByRole("button", { name: "Consulter Horizons" }));
    checkActions(results.querySelector<HTMLElement>(".m3u-detail-summary")!);
    await userEvent.click(c.getByRole("button", { name: "Lire Horizons" }));
    expect(c.getByLabelText("Played")).toHaveTextContent("0");
    canvasElement.dataset.m3uCompactChecked = "passed";
  },
};

export const SearchEditing: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const input = canvas.getByRole<HTMLInputElement>("searchbox", {
      name: "Rechercher les listes M3U",
    });
    const submit = canvas.getByRole("button", { name: "Rechercher" });
    const main = canvas.getByRole("main");
    const form = input.form!;
    await userEvent.type(input, "Rock progressif");
    await userEvent.dblClick(input);
    expect(input.selectionStart).toBe(0);
    expect(input.selectionEnd).toBe(input.value.length);
    expect(getComputedStyle(input).userSelect).toBe("text");
    expect(main).toHaveAttribute("data-submitted-query", "");
    await userEvent.keyboard("Jazz{Enter}");
    expect(input).toHaveValue("Jazz");
    expect(main).toHaveAttribute("data-submitted-query", "Jazz");
    const row = form.getBoundingClientRect();
    const field = input.getBoundingClientRect();
    const button = submit.getBoundingClientRect();
    expect(row.width).toBeLessThanOrEqual(
      25 * parseFloat(getComputedStyle(document.documentElement).fontSize) + 1,
    );
    expect(field.right).toBeLessThan(button.left);
    expect(button.right).toBeLessThanOrEqual(row.right + 1);
    canvasElement.dataset.m3uSearchEditingChecked = "passed";
  },
};
export const SearchEditingNarrow: Story = { ...SearchEditing, decorators: Narrow.decorators };

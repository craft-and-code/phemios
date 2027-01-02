import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import "../../../src/components/LibraryTools.css";
import { CatalogueDisclosure } from "../../../src/components/CatalogueDisclosure";
import { FilmChaptersView } from "../../../src/components/FilmChaptersView";
import type { Film } from "../../../src/library/film-chapters";

const film = (at: number, change: Partial<Film> = {}): Film => ({
  reference: `track:film-${at}`,
  name: `Example Concert, part ${at}.mkv`,
  chapters: 12,
  named: 11,
  split: false,
  listed: false,
  personal: false,
  ...change,
});
const meta = { title: "Catalog/FilmChapters", component: FilmChaptersView } satisfies Meta<
  typeof FilmChaptersView
>;
export default meta;
type Story = StoryObj<typeof meta>;

function Page(props: { initial: Film[]; rated?: boolean }) {
  const [films, setFilms] = createSignal(props.initial);
  return (
    <section class="page album-page">
      <div class="catalogue-maintenance">
        <CatalogueDisclosure
          class="library-tools-panel"
          open
          heading={<span>Chapitres du film</span>}
        >
          <FilmChaptersView
            films={films()}
            busy={false}
            onCheck={async (chosen) => ({ ...chosen, personal: props.rated ?? chosen.personal })}
            onSplit={(chosen, split) =>
              setFilms(
                films().map((row) =>
                  row.reference === chosen.reference ? { ...chosen, split } : row,
                ),
              )
            }
          />
        </CatalogueDisclosure>
      </div>
    </section>
  );
}
const args = { films: [], busy: false, onCheck: async (film: Film) => film, onSplit: () => {} };

/** A film rated since the page was opened is divided only after the listener has read what happens to the rating. */
export const Rated: Story = {
  args,
  render: () => <Page rated initial={[film(1)]} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    const box = () => canvas.getByRole("checkbox", { name: "Diviser en chapitres" });
    expect(box()).not.toBeChecked();
    await userEvent.click(box());
    const dialog = within(await page.findByRole("alertdialog"));
    expect(box()).not.toBeChecked();
    await userEvent.click(dialog.getByRole("button", { name: "Annuler" }));
    expect(page.queryByRole("alertdialog")).toBeNull();
    expect(box()).not.toBeChecked();
    await userEvent.click(box());
    await userEvent.click(await page.findByRole("button", { name: "Diviser le film" }));
    await waitFor(() => expect(box()).toBeChecked());
    expect(canvas.getByText(/prochain scan/)).toBeVisible();
    // Taking back a choice that was not applied yet hides nothing.
    await userEvent.click(box());
    await waitFor(() => expect(box()).not.toBeChecked());
    expect(page.queryByRole("alertdialog")).toBeNull();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.filmChaptersChecked = "passed";
  },
};

/** Several films are told apart by name, and an absent one can only be reunited. */
export const Several: Story = {
  args,
  render: () => (
    <Page
      initial={[
        film(1, { split: true, listed: true }),
        film(2, { split: true, listed: true, chapters: 0, named: 0 }),
        film(3, { chapters: 0, named: 0 }),
      ]}
    />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const boxes = canvas.getAllByRole("checkbox");
    expect(boxes.map((box) => (box as HTMLInputElement).disabled)).toEqual([false, false, true]);
    expect(canvas.getByRole("checkbox", { name: /part 2/ })).toBeChecked();
    const left = boxes.map((box) => Math.round(box.getBoundingClientRect().left));
    expect(new Set(left).size).toBe(1);
    canvasElement.dataset.filmChaptersChecked = "passed";
  },
};

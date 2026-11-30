import { createPickerAdditions } from "../../../src/components/picker-additions";
import { createDiagnosticRead } from "../../../src/library/diagnostic-read";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import type { QueueSearchItem } from "../../../src/library/queue-search";
import { QueueAddView } from "../../../src/components/QueueAddView";
const rows: QueueSearchItem[] = [
  {
    key: "one",
    reference: "track:one",
    title: "Northern Lights",
    detail: "Example Artist · First Album",
    source: "server" as const,
  },
  {
    key: "two",
    reference: "track:two",
    title: "Another Morning",
    detail: "Example Artist · First Album",
    source: "server" as const,
  },
];
const meta = {
  title: "Media/QueueAdd",
  component: QueueAddView,
  args: {
    category: "tracks",
    query: "",
    rows,
    loading: false,
    pending: "",
    added: "",
    error: "",
    more: false,
    offset: 0,
    origins: false,
    image: () => undefined,
    disabled: (_row: QueueSearchItem) => "",
    onQuery: () => {},
    onCategory: () => {},
    onAdd: () => {},
    onOffset: () => {},
    onClose: () => {},
    onRefresh: () => {},
    onCancel: () => {},
  },
  render: (args) => {
    const [query, setQuery] = createSignal(args.query),
      [category, setCategory] = createSignal(args.category),
      [added, setAdded] = createSignal("");
    return (
      <aside
        class="playback-queue"
        style={{
          height: "660px",
          "max-height": "none",
          display: "flex",
          "flex-direction": "column",
        }}
      >
        <h2>Liste de lecture</h2>
        <QueueAddView
          {...args}
          query={query()}
          category={category()}
          added={added()}
          onQuery={setQuery}
          onCategory={setCategory}
          onAdd={(row) => setAdded(row.key)}
        />
        <ol>
          <li>Current track remains here</li>
        </ol>
      </aside>
    );
  },
} satisfies Meta<typeof QueueAddView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SearchAndAdd: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      field = canvas.getByRole("searchbox");
    expect(
      [...canvasElement.querySelectorAll(".queue-add-categories button")].map(
        (button) => button.textContent,
      ),
    ).toEqual(["Tous", "Artistes", "Albums", "Pistes", "M3U", "Collections"]);
    await userEvent.type(field, "Northern");
    await expect(field).toHaveValue("Northern");
    await userEvent.click(canvas.getByRole("button", { name: /^Albums$/ }));
    await expect(canvas.getByRole("button", { name: /^Albums$/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    const add = canvas.getByRole("button", { name: "Ajouter Northern Lights à la suite" });
    await userEvent.click(add);
    await waitFor(() => expect(add).toHaveClass("download-complete"));
    expect(add).toBeDisabled();
    const firstRow = add.closest(".library-picker-row")!;
    expect(Number(getComputedStyle(firstRow).opacity)).toBeLessThan(1);
    expect(getComputedStyle(firstRow).filter).toContain("grayscale");
    await userEvent.click(
      canvas.getByRole("button", { name: "Ajouter Another Morning à la suite" }),
    );
    expect(add).toBeDisabled();
    expect(Number(getComputedStyle(firstRow).opacity)).toBeLessThan(1);
    const results = canvasElement.querySelector(".queue-add-results")!;
    if (results.clientHeight < 50) throw Error("Search results collapsed");
    canvasElement.dataset.queueAddChecked = "passed";
  },
};
export const Loading: Story = { args: { loading: true, rows: [] } };
export const Unavailable: Story = {
  args: { rows: [], error: "Serveur · Bibliothèque indisponible." },
};
export const MixedOrigins: Story = {
  args: {
    origins: true,
    rows: rows.map((row, index) => ({ ...row, source: index ? "local" : "server" })),
    disabled: (row) =>
      row.key === "two"
        ? "Lecture de plusieurs origines non prise en charge dans une seule file."
        : "",
  },
};

export const Empty: Story = {
  args: { rows: [] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      text = canvas.getByText("Aucun résultat dans cette sélection."),
      results = canvasElement.querySelector(".queue-add-results")!;
    const a = text.getBoundingClientRect(),
      b = results.getBoundingClientRect();
    expect(Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2)).toBeLessThan(1);
    expect(Math.abs((a.left + a.right) / 2 - (b.left + b.right) / 2)).toBeLessThan(1);
  },
};

export const TransferPickerGutter: Story = {
  args: {
    title: "Choisir la musique à copier",
    rows: Array.from({ length: 25 }, (_, index) => ({
      ...rows[0]!,
      key: String(index),
      title: `Selected track ${index + 1}`,
    })),
  },
  render: (args) => (
    <div class="transfer-workspace" style={{ width: "880px", "max-width": "100%" }}>
      <section class="transfer-panel">
        <h3>Musique à transférer</h3>
      </section>
      <QueueAddView {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const results = canvasElement.querySelector(".queue-add-results")!;
    const field = within(canvasElement).getByRole("searchbox");
    expect(results.scrollHeight).toBeGreaterThan(results.clientHeight);
    expect(
      results.getBoundingClientRect().right - field.getBoundingClientRect().right,
    ).toBeGreaterThanOrEqual(5);
    expect(parseFloat(getComputedStyle(results).paddingInlineEnd)).toBeGreaterThanOrEqual(6);
  },
};

export const PagingHelp: Story = {
  render: (args) => {
    const [offset, setOffset] = createSignal(0);
    return <QueueAddView {...args} offset={offset()} more={offset() < 100} onOffset={setOffset} />;
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      previous = canvas.getByRole("button", { name: "Précédent" }),
      next = canvas.getByRole("button", { name: "Suivant" });
    expect(previous).toBeDisabled();
    expect(next).toBeEnabled();
    await userEvent.click(next);
    expect(previous).toBeEnabled();
    expect(next).toBeEnabled();
    await userEvent.click(next);
    expect(previous).toBeEnabled();
    expect(next).toBeDisabled();
    await userEvent.click(previous);
    expect(next).toBeEnabled();
    expect(canvas.getByRole("navigation", { name: "Pagination" })).toBeVisible();
  },
};

/** The composer must forward the native read slot independently from row-addition activity. */
export const CancelledRefresh: Story = {
  render: (args) => {
    let calls = 0,
      finish: (() => void) | undefined;
    const read = createDiagnosticRead(
      () => ({ scope: "queue-fixture" }),
      async () => {
        if (++calls > 1)
          await new Promise<void>((done) => {
            finish = done;
          });
        return true;
      },
    );
    return (
      <>
        <QueueAddView
          {...args}
          error="Temporary source failure"
          loading={read.loading()}
          readPending={read.pending()}
          onRefresh={read.refetch}
          onCancel={read.cancel}
        />
        <button onClick={() => finish?.()}>Finish transport</button>
        <output>{read.pending() ? "Pending" : "Ready"}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() => expect(canvas.getByRole("status")).toHaveTextContent("Ready"));
    const refresh = canvas.getByRole("button", { name: "Actualiser" });
    await userEvent.click(refresh);
    await userEvent.click(canvas.getByRole("button", { name: "Arrêter" }));
    expect(refresh).toBeDisabled();
    expect(refresh.querySelector(".spinner")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Finish transport" }));
    await waitFor(() => expect(refresh).toBeEnabled());
  },
};

/** One full release covers its sole artist and exact tracks without resolving other tabs. */
export const CrossCategoryMembership: Story = {
  render: (args) => {
    const artist = {
      reference: "artist:solo",
      name: "Solo Artist",
      genre: "",
      country: null,
      biography: "",
      artwork: false,
      principalReleaseCount: 1,
    };
    const album = {
      reference: "release:only",
      artist: artist.reference,
      title: "Only Album",
      year: 2001,
      compilation: false,
      tags: [],
      trackCount: 2,
    };
    const selections = rows.map((row, index) => ({
      reference: row.reference!,
      title: row.title,
      artist: artist.name,
      album,
      number: index + 1,
      albumTotal: 2,
    }));
    const [category, setCategory] = createSignal(args.category);
    const [references, setReferences] = createSignal<readonly string[]>([]);
    const [added, setAdded] = createSignal("");
    const completed = createPickerAdditions(references, () => [artist]);
    const artistRow = {
      key: artist.reference,
      reference: artist.reference,
      title: artist.name,
      detail: "Discographie",
      source: "server" as const,
      principalReleaseCount: 1,
    };
    const albumRow = {
      key: album.reference,
      reference: album.reference,
      title: album.title,
      detail: artist.name,
      source: "server" as const,
    };
    const visible = () =>
      category() === "artists" ? [artistRow] : category() === "albums" ? [albumRow] : rows;
    return (
      <>
        <QueueAddView
          {...args}
          category={category()}
          onCategory={setCategory}
          rows={visible()}
          added={added()}
          isAdded={(row) => completed.includes(row.key, row.reference, row.principalReleaseCount)}
          onAdd={(row) => {
            setReferences(selections.map((item) => item.reference));
            completed.record(row.key, references(), selections);
            setAdded(row.key);
          }}
        />
        <button
          type="button"
          onClick={() =>
            setReferences((value) => value.filter((ref) => ref !== selections[0]!.reference))
          }
        >
          Retirer la première piste
        </button>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Albums" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Only Album à la suite" }));
    await userEvent.click(canvas.getByRole("button", { name: "Artistes" }));
    const artist = canvas.getByRole("button", { name: "Ajouter Solo Artist à la suite" });
    expect(artist).toBeDisabled();
    expect(Number(getComputedStyle(artist.closest(".library-picker-row")!).opacity)).toBeLessThan(
      1,
    );
    await userEvent.click(canvas.getByRole("button", { name: "Pistes" }));
    expect(
      canvas.getByRole("button", { name: "Ajouter Northern Lights à la suite" }),
    ).toBeDisabled();
    expect(
      canvas.getByRole("button", { name: "Ajouter Another Morning à la suite" }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Retirer la première piste" }));
    expect(
      canvas.getByRole("button", { name: "Ajouter Northern Lights à la suite" }),
    ).toBeEnabled();
    expect(
      canvas.getByRole("button", { name: "Ajouter Another Morning à la suite" }),
    ).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: "Artistes" }));
    expect(canvas.getByRole("button", { name: "Ajouter Solo Artist à la suite" })).toBeEnabled();
    canvasElement.dataset.queueAddChecked = "passed";
  },
};

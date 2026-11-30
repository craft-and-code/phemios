import landscape from "../../../public/demo/landscape.svg";
import { TransferSelection } from "../../../src/components/TransferSelection";
import type { PlayableSelection } from "../../../src/library/playback-selection";
import { TrackQueuePicker } from "../../../src/components/TrackQueuePicker";
import { addTransferSelection } from "../../../src/library/transfers";
import { RadioQueuePickerView } from "../../../src/components/RadioQueuePickerView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { createQueueSearch } from "../../../src/library/queue-search-controller";
import { normalizeName } from "../../../src/library/filtering";
import { QueueAddView } from "../../../src/components/QueueAddView";
import { PlaylistArtwork } from "../../../src/components/PlaylistArtwork";
function Demo(props: { connected: boolean; nestedArtwork?: boolean }) {
  const context = {
    owners: props.connected
      ? [
          {
            source: "server" as const,
            session: {
              server: "http://fixture.invalid",
              account: { id: "owner", username: "example", role: "user" },
            },
          },
        ]
      : [],
    albums: ["Un été", "Second Album", "13"].map((title, index) => ({
      reference: `release:${index}`,
      title,
      artist: "artist:principal",
      year: 2001,
      compilation: false,
      tags: [],
      searchFields: ["FLAC"],
    })),
    artists: [
      {
        reference: "artist:principal",
        name: "Été",
        genre: "",
        country: null,
        biography: "",
        artwork: false,
        searchFields: ["11111111-2222-4333-8444-b13900000000"],
      },
    ],
  };
  const tracks = ["Northern Lights", "Another Morning", "Thirteen"].map((title, index) => ({
    reference: `track:${index}`,
    title,
    release: index === 2 ? "release:2" : "release:0",
    album_title: index === 2 ? "13" : "Un été",
    disc_no: 1,
    track_no: index + 1,
    album_position: index + 1,
    duration_ms: 1000,
    analysis_available: false,
    spectrum_available: false,
  }));
  const search = createQueueSearch(
    () => context,
    async (path, query) => {
      if (path.endsWith("m3u-files")) throw Error("Inventory unavailable");
      if (path.endsWith("/m3u")) {
        const items = [
          {
            id: "playlist-" + "a".repeat(64),
            name: "Été mixes",
            path: "/music/summer.m3u",
            track_count: 2,
          },
        ].filter((row) => normalizeName(row.name).includes(normalizeName(query.q ?? "")));
        return { items, total: items.length, offset: 0 };
      }
      if (path.endsWith("collections"))
        return {
          items: [{ name: "Été collection", expression: "*", track_count: 12 }],
          total: 1,
          offset: 0,
        };
      const matching = tracks.filter((row) =>
        normalizeName([row.title, row.album_title].join(" ")).includes(
          normalizeName(query.q ?? ""),
        ),
      );
      return { items: matching, total: matching.length, offset: 0, limit: 50, scanned_at: 1 };
    },
  );
  const [radios, setRadios] = createSignal(false),
    [added, setAdded] = createSignal(""),
    [closed, setClosed] = createSignal(false);
  return (
    <aside
      class="playback-queue"
      style={{
        width: "460px",
        height: "680px",
        "max-height": "none",
        display: "flex",
        "flex-direction": "column",
      }}
    >
      <Show when={!closed()}>
        <QueueAddView
          category={search.category()}
          query={search.query()}
          rows={search.read.current()?.items ?? []}
          loading={search.waiting() || search.read.loading()}
          pending=""
          added={added()}
          error={search.read.error() || search.read.current()?.errors.join("\n") || ""}
          more={search.read.current()?.more ?? false}
          offset={search.offset()}
          origins={false}
          image={() => undefined}
          artwork={
            props.nestedArtwork
              ? () => (
                  <div>
                    <div class="artwork real-art">
                      <img src={landscape} alt="" />
                    </div>
                  </div>
                )
              : undefined
          }
          disabled={() =>
            props.connected ? "" : "Connectez-vous pour ajouter à la liste de lecture."
          }
          onQuery={search.setQuery}
          onRadios={() => setRadios(true)}
          radiosSelected={radios()}
          radioContent={<p>Available radio selection</p>}
          onCategory={(value) => {
            setRadios(false);
            search.chooseCategory(value);
          }}
          onSearch={search.submit}
          onOffset={search.setOffset}
          onAdd={(row) => setAdded(row.key)}
          onClose={() => setClosed(true)}
          onRefresh={() => void search.read.refetch()}
          onCancel={search.read.cancel}
        />
      </Show>
      <output aria-label="Added">{added()}</output>
      <output aria-label="Closed">{String(closed())}</output>
    </aside>
  );
}
const meta = {
  title: "Media/QueueSearch",
  component: Demo,
  args: { connected: true },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SearchCategoriesAndAdd: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      field = canvas.getByRole("searchbox");
    expect(field).toHaveFocus();
    expect(canvas.getByRole("button", { name: /^Tous$/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.type(field, "north");
    await waitFor(() =>
      expect(
        canvas.getByRole("button", { name: "Ajouter Northern Lights à la suite" }),
      ).toBeEnabled(),
    );
    expect(canvas.queryByText("Another Morning")).toBeNull();
    await userEvent.click(
      canvas.getByRole("button", { name: "Ajouter Northern Lights à la suite" }),
    );
    expect(canvas.getByLabelText("Added")).toHaveTextContent("track:0");
    await userEvent.clear(field);
    expect(canvas.queryByText("Northern Lights")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Albums" }));
    await userEvent.type(field, "ete");
    await waitFor(() => expect(canvas.getByText("Un été", { exact: true })).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "Artistes" }));
    await waitFor(() => expect(canvas.getByText("Été", { exact: true })).toBeVisible());
    await userEvent.click(canvas.getByRole("button", { name: "M3U" }));
    await waitFor(() => expect(canvas.getByText("Été mixes", { exact: true })).toBeVisible());
    expect(canvas.getByText("Serveur · Inventory unavailable")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Collections" }));
    await waitFor(() => expect(canvas.getByText("Été collection", { exact: true })).toBeVisible());
    await userEvent.click(field);
    await userEvent.keyboard("{Escape}");
    expect(canvas.getByLabelText("Closed")).toHaveTextContent("true");
  },
};
export const Interactive: Story = {};

export const NumericAlbum: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      field = canvas.getByRole("searchbox");
    await userEvent.click(canvas.getByRole("button", { name: "Albums" }));
    await userEvent.type(field, "13");
    await waitFor(() => {
      expect(canvas.getByRole("button", { name: "Ajouter 13 à la suite" })).toBeEnabled();
      expect(canvas.queryByText("Un été", { exact: true })).toBeNull();
    });
    expect(canvas.getByText("13", { exact: true })).toBeVisible();
    await userEvent.keyboard("{Enter}");
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter 13 à la suite" }));
    expect(canvas.getByLabelText("Added")).toHaveTextContent("release:2");
  },
};

export const DisconnectedNumericAlbum: Story = {
  args: { connected: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Albums" }));
    await userEvent.type(canvas.getByRole("searchbox"), "13");
    await waitFor(() => expect(canvas.getByText("13", { exact: true })).toBeVisible());
    const add = canvas.getByRole("button", { name: "Ajouter 13 à la suite" });
    expect(add).toBeDisabled();
    expect(add).toHaveAttribute("title", "Connectez-vous pour ajouter à la liste de lecture.");
    expect(canvas.getByText("Connectez-vous pour ajouter à la liste de lecture.")).toBeVisible();
    await userEvent.click(add);
    expect(canvas.getByLabelText("Added")).toBeEmptyDOMElement();
    await userEvent.click(canvas.getByRole("button", { name: "Collections" }));
    expect(canvas.queryByText("Été collection")).toBeNull();
  },
};

export const CollectionTrackCount: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Collections" }));
    expect(await canvas.findByText("12 pistes")).toBeVisible();
    expect(canvas.getByRole("button", { name: "Ajouter Été collection à la suite" })).toBeEnabled();
    canvasElement.dataset.collectionCount = "passed";
  },
};

export const AllCategories: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Tous" }));
    await userEvent.type(canvas.getByRole("searchbox"), "13");
    await waitFor(() => {
      expect(canvas.getByRole("button", { name: "Ajouter 13 à la suite" })).toBeEnabled();
      expect(canvas.getByRole("button", { name: "Ajouter Thirteen à la suite" })).toBeEnabled();
      expect(canvas.queryByRole("button", { name: "Ajouter Été à la suite" })).toBeNull();
      expect(canvas.queryByRole("button", { name: "Ajouter Été mixes à la suite" })).toBeNull();
    });
    expect(canvas.getByText("Albums · Été · 2001")).toBeVisible();
    expect(canvas.getByText("Pistes · 13")).toBeVisible();
  },
};

export const RadiosInCategoryPicker: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      radios = c.getByRole("button", { name: "Radios" }),
      collections = c.getByRole("button", { name: "Collections" });
    const categories = Array.from(radios.parentElement!.querySelectorAll<HTMLElement>("button"));
    expect(categories.indexOf(radios)).toBe(categories.indexOf(collections) + 1);
    await userEvent.click(radios);
    expect(radios).toHaveAttribute("aria-pressed", "true");
    expect(c.getByText("Available radio selection")).toBeVisible();
    expect(c.queryByRole("searchbox")).toBeNull();
    await userEvent.click(collections);
    await waitFor(() => expect(c.getByRole("searchbox")).toBeVisible());
    expect(radios).toHaveAttribute("aria-pressed", "false");
    canvasElement.dataset.radioPickerChecked = "passed";
  },
};

export const RadioGutter: Story = {
  render: () => (
    <div style={{ width: "min(450px,100%)", height: "520px" }}>
      <RadioQueuePickerView
        scope={{}}
        disabled={false}
        onAppend={async () => 1}
        query=""
        onQuery={() => {}}
        onSearch={() => {}}
        loading={false}
        error=""
        offset={0}
        onOffset={() => {}}
        result={{
          more: false,
          stations: Array.from({ length: 20 }, (_, i) => ({
            uuid: String(i),
            name: `Example radio with a long name ${i + 1}`,
            country: "France",
            countryCode: "FR",
            codec: "MP3",
            bitrate: 128,
            tags: "rock, metal",
          })),
        }}
      />{" "}
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const field = c.getByRole("searchbox", { name: "Rechercher une radio" });
    const button = c.getByRole("button", { name: "Rechercher" });
    const form = c.getByRole("search");
    expect(field).toHaveFocus();
    expect(form).toContainElement(button);
    expect(button.textContent?.trim()).toBe("");
    const a = field.getBoundingClientRect(),
      b = button.getBoundingClientRect();
    expect(b.left).toBeGreaterThanOrEqual(a.right - 1);
    expect(Math.abs(a.top + a.height / 2 - b.top - b.height / 2)).toBeLessThan(1);
    let submissions = 0;
    form.addEventListener("submit", () => submissions++);
    await userEvent.click(button);
    await userEvent.click(field);
    await userEvent.keyboard("{Enter}");
    expect(submissions).toBe(2);
    const results = canvasElement.querySelector(".queue-add-results")!,
      row = results.querySelector(".radio-queue-picker-row")!;
    expect(results.scrollHeight).toBeGreaterThan(results.clientHeight);
    expect(row.getBoundingClientRect().right).toBeLessThan(
      results.getBoundingClientRect().right - 14,
    );
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    const first = c.getByRole("button", {
      name: "Ajouter Example radio with a long name 1 à la suite",
    });
    await userEvent.click(first);
    await waitFor(() => expect(first).toBeDisabled());
    expect(row).toHaveAttribute("aria-disabled", "true");
    expect(Number(getComputedStyle(row).opacity)).toBeLessThan(1);
    await userEvent.click(
      c.getByRole("button", { name: "Ajouter Example radio with a long name 2 à la suite" }),
    );
    expect(first).toBeDisabled();
    canvasElement.dataset.radioGutterChecked = "passed";
  },
};

const longQueueArtist = "Example Artist and the Rest of the Ensemble ".repeat(5).trim();

export const CurrentQueue: Story = {
  render: () => {
    const [selected, setSelected] = createSignal(false),
      [copied, setCopied] = createSignal<PlayableSelection[]>([]);
    const first = {
      reference: "track:@phemios/local/one",
      title: "First in the queue",
      artist: longQueueArtist,
      album: null,
      number: 1,
      albumTotal: 1,
    };
    const second = {
      ...first,
      reference: "track:@phemios/local/two",
      title: "Second in the queue",
    };
    return (
      <div class="transfer-workspace">
        <QueueAddView
          title="Choisir la musique à copier"
          category="all"
          query=""
          rows={[
            { key: first.reference, title: first.title, detail: first.artist, source: "local" },
          ]}
          loading={false}
          pending=""
          added=""
          error=""
          more={false}
          offset={0}
          origins={false}
          image={() => undefined}
          disabled={() => ""}
          onQuery={() => {}}
          onCategory={() => setSelected(false)}
          onOffset={() => {}}
          onAdd={() => {}}
          onRefresh={() => {}}
          onCancel={() => {}}
          extraCategory={{
            label: "Liste de lecture",
            selected: selected(),
            onSelect: () => setSelected(true),
            content: (
              <TrackQueuePicker
                queue={[
                  first,
                  { ...first, reference: "radio:one", title: "Example Radio" },
                  second,
                  { ...first, reference: "track:cd/0011223344556677/1", title: "Example CD" },
                  first,
                ]}
                canSelect={() => true}
                artwork={(row) =>
                  row === first ? <img src={landscape} alt="" decoding="async" /> : undefined
                }
                disabled={false}
                error=""
                onAdd={(rows) => setCopied((current) => addTransferSelection(current, rows))}
              />
            ),
          }}
        />
        <TransferSelection rows={copied()} disabled={false} onRemove={() => {}} />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const libraryArt = canvasElement.querySelector(".queue-add-art")!.getBoundingClientRect();
    const libraryText = canvasElement
      .querySelector(".queue-add-description")!
      .getBoundingClientRect();
    await userEvent.click(c.getByRole("button", { name: "Liste de lecture" }));
    expect(c.queryByRole("searchbox")).toBeNull();
    const first = c.getAllByRole("listitem")[0]!;
    const queueArt = first.querySelector(".queue-add-art")!.getBoundingClientRect();
    const queueText = first.querySelector(".queue-add-description")!.getBoundingClientRect();
    expect(queueArt.left).toBeCloseTo(libraryArt.left);
    expect(queueText.left).toBeCloseTo(libraryText.left);
    expect(first.querySelector(".queue-track-position")).toHaveTextContent(/^1$/);
    expect(first.querySelector(".queue-add-art img")).toBeVisible();
    const artist = within(first).getByText(longQueueArtist);
    const lines = document.createRange();
    lines.selectNodeContents(artist);
    expect(lines.getClientRects().length).toBeGreaterThan(1);
    expect(
      Array.from(lines.getClientRects()).every((line) => line.right <= queueText.right + 1),
    ).toBe(true);
    const station = c.getByText("Example Radio");
    const radio = station.closest("li")!;
    expect(station).toBeVisible();
    expect(within(radio).getByText("Radio · non copiable")).toBeVisible();
    expect(getComputedStyle(station).color).not.toBe(
      getComputedStyle(c.getAllByText("First in the queue")[0]!).color,
    );
    expect(c.queryByText("Example CD")).toBeNull();
    expect(
      c.getAllByRole("listitem").map((row) => row.querySelector("strong")?.textContent),
    ).toEqual(["First in the queue", "Example Radio", "Second in the queue", "First in the queue"]);
    await userEvent.click(c.getByRole("button", { name: "Ajouter les pistes de la liste" }));
    const transfer = within(canvasElement.querySelector<HTMLElement>(".transfer-selection-panel")!);
    expect(transfer.getByRole("heading", { name: "Musique à transférer" })).toBeVisible();
    expect(
      transfer.getAllByRole("listitem").map((row) => row.querySelector("strong")?.textContent),
    ).toEqual(["First in the queue", "Second in the queue"]);
    expect(transfer.queryByText("Example Radio")).toBeNull();
    canvasElement.dataset.transferQueueChecked = "passed";
  },
};

export const CurrentQueueForRules: Story = {
  render: () => {
    const [selected, setSelected] = createSignal(false);
    const [references, setReferences] = createSignal<string[]>([]);
    const first = {
      reference: "track:@phemios/local/one",
      title: "Northern Lights",
      artist: "Example Artist",
      album: null,
      number: 1,
      albumTotal: 1,
    };
    return (
      <>
        <QueueAddView
          title="Choisir des éléments pour la recherche"
          category="all"
          query=""
          rows={[
            { key: "m3u", title: "Mix M3U", category: "m3u", detail: "", source: "local" },
            {
              key: "collection",
              title: "Collection du soir",
              category: "collections",
              detail: "",
              source: "local",
            },
          ]}
          loading={false}
          pending=""
          added=""
          error=""
          more={false}
          offset={0}
          origins={false}
          image={() => undefined}
          artwork={(row) => (
            <PlaylistArtwork covers={row.key === "m3u" ? [landscape] : [landscape, landscape]} />
          )}
          disabled={() => ""}
          onQuery={() => {}}
          onCategory={() => setSelected(false)}
          onOffset={() => {}}
          onAdd={() => {}}
          onRefresh={() => {}}
          onCancel={() => {}}
          extraCategory={{
            label: "Liste de lecture",
            selected: selected(),
            onSelect: () => setSelected(true),
            content: (
              <TrackQueuePicker
                search
                queue={[
                  first,
                  { ...first, reference: "radio:one", title: "Example Radio" },
                  { ...first, reference: "track:@phemios/server/two", title: "Remote Track" },
                  { ...first, reference: "track:cd/0011223344556677/1", title: "CD Track" },
                ]}
                artwork={(row) =>
                  row === first ? <img src={landscape} alt="" decoding="async" /> : undefined
                }
                canSelect={(reference) => reference === first.reference}
                disabled={false}
                error=""
                onAdd={(rows) => setReferences(rows.map((row) => row.reference))}
              />
            ),
          }}
        />
        <output>{references().join(", ")}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const tabs = canvasElement.querySelector(".queue-add-categories")!;
    const queue = c.getByRole("button", { name: "Liste de lecture" });
    expect(tabs.querySelector("button:last-child")).toBe(queue);
    for (const [title, count] of [
      ["Mix M3U", 1],
      ["Collection du soir", 2],
    ] as const) {
      const row = c.getByText(title).closest(".library-picker-row")!;
      const mosaic = row.querySelector(".playlist-artwork")!;
      expect(mosaic.querySelectorAll("img")).toHaveLength(count);
      expect(mosaic.getBoundingClientRect().width).toBeLessThanOrEqual(
        row.querySelector(".queue-add-art")!.getBoundingClientRect().width,
      );
    }
    await userEvent.click(queue);
    const first = c.getByText("Northern Lights").closest(".library-picker-row")!;
    await expect(first.querySelector(".queue-add-art img")).toBeVisible();
    expect(c.getByText("Radio · hors recherche musicale")).toBeVisible();
    expect(c.queryByText("Remote Track")).toBeNull();
    expect(c.queryByText("CD Track")).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Sélectionner les pistes de la liste" }));
    expect(c.getByRole("status")).toHaveTextContent(/^track:@phemios\/local\/one$/);
    canvasElement.dataset.searchQueueChecked = "passed";
  },
};

export const DeferredArtwork: Story = {
  ...NumericAlbum,
  args: { nestedArtwork: true },
  play: async (context) => {
    await NumericAlbum.play!(context);
    const image = context.canvasElement.querySelector(".queue-add-art .artwork")!;
    const frame = image.closest(".queue-add-art")!.getBoundingClientRect();
    const rectangle = image.getBoundingClientRect();
    expect(rectangle.width).toBeGreaterThanOrEqual(frame.width - 2);
    expect(rectangle.height).toBeGreaterThanOrEqual(frame.height - 2);
    expect(rectangle.right).toBeLessThanOrEqual(frame.right);
    context.canvasElement.dataset.deferredArtworkChecked = "passed";
  },
};

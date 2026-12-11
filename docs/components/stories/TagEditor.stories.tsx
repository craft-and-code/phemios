import { tagPlaybackAction } from "../../../src/tag-editor/playback";
import { Show } from "solid-js";
import { CoverPlayView } from "../../../src/components/CoverPlayView";
import { PlayingBarsView } from "../../../src/components/PlayingBarsView";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { TagEditorPanel } from "../../../src/tag-editor/TagEditorPanel";
import { createTagEditor } from "../../../src/tag-editor/controller";
import type { AccountSession } from "../../../src/library/server";
import { QueueAddView } from "../../../src/components/QueueAddView";
import { Icon } from "../../../src/components/Icon";
import fixturePhoto from "../fixtures/artist-magazine-photo.png";
import fixtureLabel from "../fixtures/label-logo-grayscale-alpha.png";
import type { Snapshot } from "../../../src/tag-editor/model";
const meta = {
  title: "Tools/TagEditor",
  parameters: { layout: "fullscreen" },
  args: { rows: 2, pending: false, untagged: false, pictures: false },
} satisfies Meta<{ rows: number; pending: boolean; untagged: boolean; pictures: boolean }>;
export default meta;
type Story = StoryObj<{ rows: number; pending: boolean; untagged: boolean; pictures: boolean }>;
export const Review: Story = {
  render: (args) => {
    const owner: AccountSession = {
      server: "https://fixture.example",
      nativeSession: "fictional",
      account: { id: "local", username: "operator", role: "admin" },
    };
    const [playing, setPlaying] = createSignal("");
    const [paused, setPaused] = createSignal(false);
    const [writes, setWrites] = createSignal(0),
      [query, setQuery] = createSignal(""),
      [category, setCategory] = createSignal<
        "all" | "artists" | "albums" | "tracks" | "m3u" | "collections"
      >("all");
    const sourceRows = [
      {
        key: "one",
        title: "Northern Lights",
        reference: "track:@phemios/local/one",
        source: "local" as const,
        detail: "Fixture Artist · First Album",
      },
      {
        key: "two",
        title: "Another Morning",
        reference: "track:@phemios/local/two",
        source: "local" as const,
        detail: "Fixture Artist · First Album",
      },
    ];
    const count = Math.max(2, Math.min(256, args.rows));
    for (let index = 2; index < count; index++)
      sourceRows.push({
        key: `extra${index}`,
        title: `Fixture track ${index + 1}`,
        reference: `track:@phemios/local/extra${index}`,
        source: "local",
        detail: "Fixture Artist · First Album",
      });
    const baseline = (name: string): Snapshot => ({
      revision: "a".repeat(64),
      format: "VorbisComments",
      fields: args.untagged
        ? {}
        : {
            title: [name === "one" ? "Northern Lights" : "Another Morning"],
            artist: ["Fixture Artist"],
            album: ["First Album"],
            album_artist: ["Fixture Artist"],
            year: ["2001"],
            genre: ["Rock"],
            track: [name === "one" ? "1/2" : "2/2"],
            disc: ["1/1"],
            comment: ["Original comment\nSecond line"],
            "extra:ISRC": ["XXABC0000001"],
          },
      available: ["extra:ISRC", "extra:MOOD"],
    });
    const editor = createTagEditor({
      cached: async () => true,
      ...(args.pictures ? { pictures: async () => true } : {}),
      scope: () => ({ source: "local", owner }),
      request: async (path, raw) => {
        const body = raw as {
          references?: string[];
          id?: string;
          role?: number;
          reference?: string;
          operation?: string;
          recording_id?: string;
          release_id?: string;
          offset?: number;
          cached?: boolean;
          changes?: { reference: string; fields: Snapshot["fields"] }[];
        };
        if (path.endsWith("/pictures")) {
          // Original fictional images exercise the same hex/blob path as the desktop API.
          const images = await Promise.all(
            [fixturePhoto, fixtureLabel].map(
              async (url) => new Uint8Array(await (await fetch(url)).arrayBuffer()),
            ),
          );
          const admitted = sourceRows.filter((row) => body.references?.includes(row.reference));
          const [photo, label] = images;
          const items = [
            { id: "a".repeat(64), role: 3, data: photo!, file: "one", shared: true },
            { id: "b".repeat(64), role: 3, data: label!, file: "two", shared: false },
            { id: "b".repeat(64), role: 4, data: label!, file: "one", shared: false },
          ];
          if (body.references) {
            return {
              partial: false,
              items: items.flatMap((item) => {
                const row = item.shared
                  ? admitted[0]
                  : admitted.find((row) => row.key === item.file);
                return row
                  ? [
                      {
                        id: item.id,
                        role: item.role,
                        format: "png",
                        bytes: item.data.length,
                        reference: row.reference,
                        count: item.shared ? admitted.length : 1,
                      },
                    ]
                  : [];
              }),
            };
          }
          const image = items.find((item) => item.id === body.id && item.role === body.role)!;
          const encoded = Array.from(image.data, (byte) => byte.toString(16).padStart(2, "0")).join(
            "",
          );
          return { id: image.id, role: image.role, format: "png", encoded };
        }
        if (path.endsWith("/identify")) {
          if (body.operation === "analyze")
            return {
              items: [
                { reference: body.reference, file_name: "one.flac", snapshot: baseline("one") },
              ],
              errors: [],
              requires_approval: false,
              identification: {
                reference: body.reference,
                revision: "a".repeat(64),
                matches: [
                  {
                    id: "00000000-0000-4000-8000-000000000011",
                    score: 0.98,
                    title: "Northern Lights",
                    artist: "Fixture Artist",
                    album: "First Album",
                  },
                  {
                    id: "00000000-0000-4000-8000-000000000012",
                    score: 0.75,
                    title: "Northern Lights (Live)",
                    artist: "Fixture Artist",
                    album: "Concert",
                  },
                ],
              },
            };
          return {
            recording_id: body.recording_id,
            offset: body.offset ?? 0,
            total: 2,
            next_offset: null,
            items: [
              {
                id: "00000000-0000-4000-8000-000000000021",
                title: "First Album",
                artist: "Fixture Artist",
                date: "2001",
                country: "FR",
                format: "CD",
                description: "Original",
                barcode: "",
              },
              {
                id: "00000000-0000-4000-8000-000000000022",
                title: "First Album",
                artist: "Fixture Artist",
                date: "2011",
                country: "GB",
                format: "CD",
                description: "Deluxe",
                barcode: "",
              },
            ],
          };
        }
        if (path.endsWith("/musicbrainz") && body.release_id)
          return {
            source: `https://musicbrainz.org/release/${body.release_id}`,
            items: [
              {
                track: 1,
                disc: 1,
                recording_id: "00000000-0000-4000-8000-000000000011",
                fields: {
                  title: ["Northern Lights"],
                  artist: ["Fixture Artist"],
                  album: ["First Album"],
                  album_artist: ["Fixture Artist"],
                  year: ["2011"],
                  track: ["1/12"],
                  disc: ["1/1"],
                },
              },
              {
                track: 12,
                disc: 1,
                recording_id: "00000000-0000-4000-8000-000000000011",
                fields: { title: ["Northern Lights (Bonus)"], track: ["12/12"] },
              },
            ],
          };
        if (path.endsWith("/read") && body.cached && args.pending) return new Promise(() => {});
        if (path.endsWith("/read"))
          return {
            items: (body.references ?? []).map((reference) => ({
              reference,
              file_name: `${reference.split("/").at(-1)}.flac`,
              cached: !!body.cached,
              snapshot: body.cached
                ? {
                    ...baseline(reference.split("/").at(-1)!),
                    revision: null,
                    available: [],
                    fields: Object.fromEntries(
                      Object.entries(baseline(reference.split("/").at(-1)!).fields).filter(
                        ([key]) => !key.startsWith("extra:"),
                      ),
                    ),
                  }
                : baseline(reference.split("/").at(-1)!),
            })),
            errors: [],
            requires_approval: false,
          };
        if (path.endsWith("/write")) {
          setWrites((v) => v + 1);
          return {
            items: (body.changes ?? []).map((change) => ({
              reference: change.reference,
              snapshot: {
                ...baseline(change.reference.split("/").at(-1)!),
                revision: "b".repeat(64),
                fields: {
                  ...baseline(change.reference.split("/").at(-1)!).fields,
                  ...change.fields,
                },
              },
            })),
            rescan_required: true,
          };
        }
        return {
          source: "https://musicbrainz.org/release/00000000-0000-4000-8000-000000000001",
          items: [],
        };
      },
    });
    return (
      <main
        class="page result-page tag-editor-page"
        style={{ padding: "24px", "box-sizing": "border-box", "min-width": "0" }}
      >
        <TagEditorPanel
          editor={editor}
          picker={
            <QueueAddView
              title="Ajouter des pistes à l’éditeur"
              footer="Les fichiers restent inchangés jusqu’à votre validation."
              category={category()}
              query={query()}
              rows={sourceRows}
              loading={false}
              pending=""
              added=""
              error=""
              more={false}
              offset={0}
              origins={false}
              image={() => undefined}
              disabled={() => (editor.writable() ? "" : "Indisponible")}
              onQuery={setQuery}
              onCategory={setCategory}
              onAdd={(row) =>
                void editor
                  .add(
                    count > 2 && row.key === "one"
                      ? sourceRows.map((item) => item.reference)
                      : [row.reference!],
                  )
                  .catch(() => {})
              }
              onOffset={() => {}}
              onRefresh={() => {}}
              onCancel={() => {}}
              actionLabel={(row) => `Ajouter ${row.title}`}
            />
          }
          cover={(row) => (
            <>
              {" "}
              <div
                style={{
                  background: row.file_name.startsWith("one") ? "#34545e" : "#645544",
                  display: "grid",
                  "place-items": "center",
                }}
              >
                <Icon name="disc" />
              </div>
              <CoverPlayView
                reference={row.reference}
                title={row.file_name}
                action={tagPlaybackAction(
                  row.reference,
                  playing(),
                  paused() ? "paused" : "playing",
                )}
                onPlay={async () => {
                  if (playing() === row.reference) setPaused((value) => !value);
                  else {
                    setPlaying(row.reference);
                    setPaused(false);
                  }
                }}
              />
              <Show when={playing() === row.reference}>
                <PlayingBarsView reference={row.reference} playing={!paused()} level={0.6} />
              </Show>
            </>
          )}
        />
        <output data-testid="tag-writes" hidden>
          {writes()}
        </output>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Another Morning" }));
    await waitFor(() => expect(canvas.getByText("2 fichier(s) · 2 sélectionné(s)")).toBeVisible());
    canvas.getByRole("button", { name: "Lire one.flac" }).focus();
    await userEvent.click(canvas.getByRole("button", { name: "Lire one.flac" }));
    expect(canvas.getByRole("img", { name: "Niveau audio de la piste en lecture" })).toBeVisible();
    const coverBox = canvasElement
      .querySelector<HTMLElement>(".tag-row-cover")!
      .getBoundingClientRect();
    const playBox = canvas.getByRole("button", { name: "Mettre en pause" }).getBoundingClientRect();
    expect(playBox.left).toBeGreaterThanOrEqual(coverBox.left);
    expect(playBox.bottom).toBeLessThanOrEqual(coverBox.bottom);
    const move = canvas.getByRole("button", { name: "Déplacer one.flac" });
    move.focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(canvasElement.querySelector("tbody tr")?.getAttribute("data-tag-reference")).toBe(
      "track:@phemios/local/two",
    );
    // The native route and pointer route share insertion admission and the inert row preview.
    const target = canvasElement.querySelector("tbody tr")!,
      transfer = new DataTransfer();
    const clientY = target.getBoundingClientRect().top + 2;
    fireEvent.dragStart(move, { dataTransfer: transfer });
    fireEvent.dragOver(target, { dataTransfer: transfer, clientY });
    fireEvent.drop(target, { dataTransfer: transfer, clientY });
    fireEvent.dragEnd(move, { dataTransfer: transfer });
    expect(canvasElement.querySelector("tbody tr")?.getAttribute("data-tag-reference")).toBe(
      "track:@phemios/local/one",
    );
    move.focus();
    await userEvent.keyboard("{ArrowDown}");
    await userEvent.click(canvas.getByRole("button", { name: "Titre · one.flac" }));
    await userEvent.keyboard("{F2}");
    const input = canvas.getByRole("textbox", { name: "Modifier Titre · one.flac" });
    await userEvent.clear(input);
    await userEvent.type(input, "Reviewed title{Enter}");
    expect(canvas.getByRole("button", { name: "Titre · one.flac" })).toHaveTextContent(
      "Reviewed title",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Commentaires · one.flac" }));
    await userEvent.keyboard("{F2}");
    const comment = canvas.getByRole("textbox", { name: "Modifier Commentaires · one.flac" });
    expect(comment).toHaveValue("Original comment\nSecond line");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(canvas.getByRole("button", { name: "Tout sélectionner" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Sélection \(/ }));
    const album = canvas.getByRole("textbox", { name: "Sélection · Album" });
    await userEvent.clear(album);
    await userEvent.type(album, "Reviewed album");
    await userEvent.click(canvas.getByRole("button", { name: "Appliquer à la sélection" }));
    expect(canvas.getByTestId("tag-writes")).toHaveTextContent("0");
    await userEvent.click(canvas.getByRole("button", { name: "Vérifier les modifications (2)" }));
    const modal = await within(document.body).findByRole("alertdialog");
    expect(within(modal).getByText("Northern Lights", { exact: true })).toBeVisible();
    expect(within(modal).getByText("Reviewed title", { exact: true })).toBeVisible();
    await userEvent.click(within(modal).getByRole("button", { name: "Annuler" }));
    expect(canvas.getByTestId("tag-writes")).toHaveTextContent("0");
    await userEvent.click(canvas.getByText("MusicBrainz · choisir une édition", { exact: true }));
    const edition = canvas.getByPlaceholderText("https://musicbrainz.org/release/…");
    const propose = canvas.getByRole("button", { name: "Proposer les tags" });
    expect(
      propose.getBoundingClientRect().top - edition.getBoundingClientRect().bottom,
    ).toBeGreaterThanOrEqual(11);
    await userEvent.type(edition, "00000000-0000-4000-8000-000000000001");
    expect(propose).toBeEnabled();
    const region = canvas.getByRole("region", { name: "Tableau des tags" });
    expect(region.scrollWidth).toBeGreaterThan(region.clientWidth);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

export const CompactTable: Story = {
  render: Review.render!,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Another Morning" }));
    const rows = () => [
      ...canvasElement.querySelectorAll<HTMLTableRowElement>("tbody tr[data-tag-reference]"),
    ];
    await waitFor(() => expect(rows()).toHaveLength(2));
    expect(
      canvas.getByRole("checkbox", { name: "Inclure les pistes exclues (audio et vidéo)" }),
    ).toBeChecked();
    expect(rows()[0]!.querySelector('input[type="checkbox"]')).toBeNull();
    expect(
      canvasElement.querySelector(".tag-row-cover")!.getBoundingClientRect().width,
    ).toBeLessThanOrEqual(32);
    await userEvent.click(rows()[0]!);
    expect(rows()[0]).toHaveAttribute("aria-selected", "true");
    expect(rows()[1]).toHaveAttribute("aria-selected", "false");
    fireEvent.click(rows()[1]!, { ctrlKey: true });
    expect(rows().every((row) => row.getAttribute("aria-selected") === "true")).toBe(true);
    await userEvent.click(canvas.getByRole("button", { name: "Titre · one.flac" }));
    await userEvent.keyboard("{F2}");
    const input = canvas.getByRole("textbox", { name: "Modifier Titre · one.flac" });
    expect(input.getBoundingClientRect().height).toBeLessThanOrEqual(28);
    await userEvent.keyboard("{Escape}");
    fireEvent.click(canvas.getByRole("button", { name: "Trier par Titre" }));
    expect(rows()[0]!.dataset.tagReference).toBe("track:@phemios/local/two");
    fireEvent.click(canvas.getByRole("button", { name: "Trier par Titre" }));
    expect(rows()[0]!.dataset.tagReference).toBe("track:@phemios/local/one");
    const header = canvas.getByRole("button", { name: "Trier par Album" });
    header.focus();
    await userEvent.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(
      [...canvasElement.querySelectorAll("th[data-tag-column]")]
        .slice(0, 4)
        .map((h) => h.getAttribute("data-tag-column")),
    ).toEqual(["track", "title", "album", "artist"]);
    const grip = canvas.getByRole("button", { name: "Déplacer one.flac" });
    const target = rows()[1]!,
      box = target.getBoundingClientRect(),
      transfer = new DataTransfer();
    fireEvent.dragStart(grip, { dataTransfer: transfer });
    fireEvent.dragOver(target, { dataTransfer: transfer, clientY: box.bottom - 2 });
    expect(target).toHaveClass("tag-row-drop-after");
    expect(getComputedStyle(target).outlineStyle).toBe("none");
    fireEvent.drop(target, { dataTransfer: transfer, clientY: box.bottom - 2 });
    fireEvent.dragEnd(grip, { dataTransfer: transfer });
    expect(rows()[1]!.dataset.tagReference).toBe("track:@phemios/local/one");
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

export const ManyRows: Story = {
  render: Review.render!,
  args: { rows: 40 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await waitFor(() =>
      expect(canvasElement.querySelectorAll("tbody tr[data-tag-reference]")).toHaveLength(40),
    );
    const region = canvas.getByRole("region", { name: "Tableau des tags" });
    expect(region.scrollHeight).toBeGreaterThan(region.clientHeight);
    expect(region.getBoundingClientRect().height).toBeLessThanOrEqual(
      Math.max(180, window.innerHeight - 245) + 2,
    );
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

/** Separate selection clicks must not edit, and editing must never resize any column. */
export const TwoClickEditing: Story = {
  render: Review.render!,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Another Morning" }));
    const title = () => canvas.getByRole("button", { name: "Titre · one.flac" });
    const input = () => canvas.queryByRole("textbox", { name: "Modifier Titre · one.flac" });
    const geometry = () => {
      // Focusing an offscreen action may scroll a narrow host; content geometry must stay fixed.
      const region = canvas.getByRole("region", { name: "Tableau des tags" });
      return [...region.querySelectorAll("th")].map((node) => {
        const box = node.getBoundingClientRect();
        return [box.left + region.scrollLeft, box.width];
      });
    };
    const before = geometry();
    await userEvent.click(title());
    expect(input()).toBeNull();
    expect(canvas.getByText("2 fichier(s) · 1 sélectionné(s)")).toBeVisible();
    await userEvent.dblClick(title());
    expect(input()).toBeNull();
    const clicked = performance.now();
    await waitFor(() => expect(performance.now() - clicked).toBeGreaterThan(500));
    await userEvent.click(title());
    expect(input()).toBeVisible();
    expect(input()!.getBoundingClientRect().width).toBeGreaterThan(170);
    expect(geometry()).toEqual(before);
    await userEvent.clear(input()!);
    await userEvent.type(
      input()!,
      "A very long reviewed title that exceeds the width of the column and should never push its neighbours{Enter}",
    );
    expect(geometry()).toEqual(before);
    expect(canvas.getByRole("button", { name: "Rétablir Titre · one.flac" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Rétablir Titre · one.flac" }));
    expect(geometry()).toEqual(before);
    expect(title()).toHaveTextContent("Northern Lights");
    fireEvent.click(canvas.getByRole("button", { name: "Titre · two.flac" }), { ctrlKey: true });
    expect(input()).toBeNull();
    expect(canvas.getByText("2 fichier(s) · 2 sélectionné(s)")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Ne rien sélectionner" }));
    expect(canvas.getByText("2 fichier(s) · 0 sélectionné(s)")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Inverser la sélection" }));
    expect(canvas.getByText("2 fichier(s) · 2 sélectionné(s)")).toBeVisible();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

export const ClearFieldsAndCentredMeter: Story = {
  render: Review.render!,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Another Morning" }));
    const headers = [...canvasElement.querySelectorAll("th[data-tag-column]")];
    expect(headers[0]).toHaveAttribute("data-tag-column", "track");
    expect(headers[1]).toHaveAttribute("data-tag-column", "title");
    const track = canvas.getByRole("button", { name: "Piste · one.flac" });
    await userEvent.click(track);
    await userEvent.keyboard("{F2}");
    const number = canvas.getByRole("textbox", { name: "Modifier Piste · one.flac" });
    await userEvent.clear(number);
    await userEvent.type(number, "100/100");
    expect(number.scrollWidth).toBeLessThanOrEqual(number.clientWidth + 1);
    expect(headers[0]!.getBoundingClientRect().width).toBeLessThan(100);
    await userEvent.keyboard("{Enter}");
    await userEvent.click(canvas.getByRole("button", { name: "Tout sélectionner" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Sélection \(/ }));
    await userEvent.click(canvas.getByRole("textbox", { name: "Sélection · Album" }));
    await userEvent.keyboard("{Tab}{Enter}");
    expect(canvas.getByRole("textbox", { name: "Sélection · Album" })).toHaveValue("");
    await userEvent.click(canvas.getByRole("button", { name: "Titre · one.flac" }));
    await userEvent.keyboard("{F2}");
    const titleInput = canvas.getByRole("textbox", { name: "Modifier Titre · one.flac" });
    await userEvent.keyboard("{Tab}");
    expect(canvas.getByRole("button", { name: "Effacer Titre · one.flac" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(titleInput).toHaveValue("");
    await userEvent.keyboard("{Escape}");
    await userEvent.click(canvas.getByRole("button", { name: "Tout sélectionner" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Sélection \(/ }));
    await userEvent.click(canvas.getByRole("textbox", { name: "Sélection · Album" }));
    await userEvent.keyboard("{Tab}{Enter}");
    await userEvent.click(canvas.getByRole("button", { name: "Appliquer à la sélection" }));
    expect(canvas.getByRole("button", { name: "Album · one.flac" })).toHaveTextContent("—");
    expect(canvas.getByRole("button", { name: "Album · two.flac" })).toHaveTextContent("—");
    canvas.getByRole("button", { name: "Lire one.flac" }).focus();
    await userEvent.click(canvas.getByRole("button", { name: "Lire one.flac" }));
    const meter = canvas
      .getByRole("img", { name: "Niveau audio de la piste en lecture" })
      .getBoundingClientRect();
    const cover = canvasElement.querySelector(".tag-row-cover")!.getBoundingClientRect();
    expect(Math.abs((meter.left + meter.right - cover.left - cover.right) / 2)).toBeLessThan(1);
    expect(Math.abs((meter.top + meter.bottom - cover.top - cover.bottom) / 2)).toBeLessThan(1);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter" }));
    const query = canvas.getByRole("searchbox", { name: "Rechercher dans la bibliothèque" });
    await userEvent.type(query, "Fixture");
    expect(canvas.queryByRole("button", { name: "Effacer la recherche" })).toBeNull();
    await userEvent.clear(query);
    expect(query).toHaveValue("");
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

/** The table starts alongside the tools; field focus alone keeps clear actions hidden. */
export const Workspace: Story = {
  render: Review.render!,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Another Morning" }));
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: "Titre · one.flac" })).toBeVisible(),
    );
    const table = canvas.getByRole("region", { name: "Tableau des tags" });
    const main = canvasElement.querySelector(".tag-editor-main")!.getBoundingClientRect();
    if (innerWidth > 900) expect(table.getBoundingClientRect().top - main.top).toBeLessThan(130);
    await userEvent.click(canvas.getByRole("button", { name: /^Sélection \(/ }));
    const album = canvas.getByRole("textbox", { name: "Sélection · Album" });
    expect(canvas.getByLabelText("Effacer Sélection · Album")).not.toBeVisible();
    await userEvent.click(album);
    expect(canvas.getByLabelText("Effacer Sélection · Album")).not.toBeVisible();
    await userEvent.keyboard("{Tab}");
    expect(canvas.getByRole("button", { name: "Effacer Sélection · Album" })).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Titre · one.flac" }));
    expect(canvas.getByLabelText("Effacer Sélection · Album")).not.toBeVisible();
    const play = canvas.getByRole("button", { name: "Lire one.flac" });
    play.focus();
    await userEvent.click(play);
    expect(canvas.getByRole("button", { name: "Mettre en pause" })).toHaveAttribute(
      "data-play-action",
      "pause",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Mettre en pause" }));
    expect(canvas.getByRole("button", { name: "Reprendre la lecture" })).toHaveAttribute(
      "data-play-action",
      "resume",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Masquer les outils" }));
    expect(canvasElement.querySelector(".tag-editor-side")).not.toBeVisible();
    expect(table.getBoundingClientRect().width).toBeGreaterThan(main.width - 1);
    await userEvent.click(canvas.getByRole("button", { name: "Afficher les outils" }));
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};
export const ImportPending: Story = {
  render: Review.render!,
  args: { pending: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    const loader = await canvas.findByRole("status", { name: "Chargement des pistes…" });
    const area = canvasElement.querySelector(".tag-editor-empty")!.getBoundingClientRect();
    const spinner = loader.getBoundingClientRect();
    expect(Math.abs((spinner.left + spinner.right - area.left - area.right) / 2)).toBeLessThan(1);
    expect(canvasElement.querySelector(".tag-editor-empty > svg")).toBeNull();
    expect(loader.closest(".tag-table-workspace")).not.toBeNull();
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

/** Field and inline clears share the thin close icon and remain keyboard accessible. */
export const ClearAppearance: Story = {
  render: Review.render!,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const search = canvas.getByRole("searchbox", { name: "Rechercher dans la bibliothèque" });
    const color = getComputedStyle(search).color;
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Sélection \(/ }));
    const album = canvas.getByRole("textbox", { name: "Sélection · Album" });
    const clear = canvas.getByLabelText("Effacer Sélection · Album");
    expect(clear).not.toBeVisible();
    const artist = canvas.getByRole("textbox", { name: "Sélection · Artiste" });
    const otherClear = canvas.getByLabelText("Effacer Sélection · Artiste");
    await userEvent.click(artist);
    expect(otherClear).not.toBeVisible();
    await userEvent.click(album);
    expect(clear).not.toBeVisible();
    expect(otherClear).not.toBeVisible();
    expect(album).toHaveAttribute("type", "search");
    await userEvent.keyboard("{Escape}");
    expect(album).toHaveValue("First Album");
    expect(clear.querySelector("svg")).toHaveAttribute("stroke-width", "1.6");
    const hit = clear.getBoundingClientRect();
    expect(hit.width).toBeGreaterThanOrEqual(14);
    expect(hit.height).toBeGreaterThanOrEqual(14);
    expect(getComputedStyle(clear).borderWidth).toBe("0px");
    expect(getComputedStyle(clear).backgroundColor).toBe("rgba(0, 0, 0, 0)");
    expect(getComputedStyle(clear).color).toBe(color);
    await userEvent.keyboard("{Tab}");
    expect(clear).toHaveFocus();
    expect(clear).toBeVisible();
    await userEvent.keyboard("{Enter}");
    expect(album).toHaveValue("");
    expect(album).toHaveFocus();
    await userEvent.click(canvas.getByRole("button", { name: "Titre · one.flac" }));
    await userEvent.keyboard("{F2}");
    const inline = canvas.getByRole("button", { name: "Effacer Titre · one.flac" });
    expect(inline).not.toBeVisible();
    expect(inline.querySelector("svg")).toHaveAttribute("stroke-width", "1.6");
    expect(getComputedStyle(inline).borderWidth).toBe("0px");
    await userEvent.keyboard("{Tab}");
    expect(inline).toHaveFocus();
    expect(inline).toBeVisible();
    await userEvent.keyboard("{Enter}");
    expect(canvas.getByRole("textbox", { name: "Modifier Titre · one.flac" })).toHaveValue("");
    await userEvent.keyboard("{Escape}");
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

/** Untagged files require human performance, edition and position decisions before staging. */
export const AcousticIdentification: Story = {
  render: Review.render!,
  args: { untagged: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Sélection \(/ }));
    await userEvent.click(canvas.getByText("Identifier par le son", { selector: "summary" }));
    await userEvent.click(canvas.getByRole("button", { name: "Analyser le son" }));
    await waitFor(() =>
      expect(canvas.getByRole("combobox", { name: "Correspondance sonore" })).toBeEnabled(),
    );
    expect(canvas.getByRole("button", { name: "Vérifier les modifications (0)" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("combobox", { name: "Correspondance sonore" }));
    await userEvent.click(within(document.body).getByRole("option", { name: /Confiance : 98/ }));
    await waitFor(() =>
      expect(canvas.getByRole("combobox", { name: "Édition MusicBrainz" })).toBeEnabled(),
    );
    await userEvent.click(canvas.getByRole("combobox", { name: "Édition MusicBrainz" }));
    await userEvent.click(within(document.body).getByRole("option", { name: /2011.*Deluxe/ }));
    await waitFor(() =>
      expect(canvas.getByRole("combobox", { name: "Position dans l’édition" })).toBeEnabled(),
    );
    const propose = canvas.getByRole("button", { name: "Proposer ces tags dans le tableau" });
    expect(propose).toBeDisabled();
    await userEvent.click(canvas.getByRole("combobox", { name: "Position dans l’édition" }));
    await userEvent.click(
      within(document.body).getByRole("option", { name: "Disque 1, piste 1 · Northern Lights" }),
    );
    await userEvent.click(propose);
    expect(canvas.getByRole("button", { name: "Titre · one.flac" })).toHaveTextContent(
      "Northern Lights",
    );
    expect(canvas.getByRole("button", { name: "Piste · one.flac" })).toHaveTextContent("1/12");
    expect(canvas.getByRole("button", { name: "Vérifier les modifications (1)" })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: "Vérifier les modifications (1)" }));
    const dialog = await within(document.body).findByRole("alertdialog", {
      name: "Vérifier avant d’écrire les tags",
    });
    expect(within(dialog).getByText("Northern Lights")).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

export const HelpAlignment: Story = {
  render: Review.render!,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const help = canvas.getByText("Aide à l’édition", { selector: "summary" });
    const aligned = () => {
      const main = canvasElement.querySelector(".tag-editor-main")!.getBoundingClientRect();
      expect(Math.abs(help.getBoundingClientRect().right - main.right)).toBeLessThan(1);
    };
    aligned();
    await userEvent.click(help);
    aligned();
    await userEvent.click(help);
    aligned();
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    aligned();
    await userEvent.click(help);
    aligned();
    await userEvent.click(canvas.getByRole("button", { name: "Masquer les outils" }));
    aligned();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

/** Mixed values, ordinary fields and inline/advanced edits share the thin cross and inset. */
export const ClearConsistency: Story = {
  render: Review.render!,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Another Morning" }));
    await userEvent.click(canvas.getByRole("button", { name: "Album · two.flac" }));
    await userEvent.keyboard("{F2}{Control>}a{/Control}Other Album{Enter}");
    await userEvent.click(canvas.getByRole("button", { name: "Tout sélectionner" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Sélection \(/ }));
    const album = canvas.getByRole("textbox", { name: "Sélection · Album" });
    await userEvent.click(album);
    const clear = canvas.getByRole("button", { name: "Effacer Sélection · Album" });
    const mark = clear.querySelector("svg")!;
    expect(mark).toHaveAttribute("stroke-width", "1.6");
    for (const label of canvasElement.querySelectorAll<HTMLLabelElement>("label")) {
      const field = label.control;
      if (field && !field.matches(":disabled"))
        expect(getComputedStyle(label).cursor).toBe("pointer");
    }
    expect(getComputedStyle(album.closest("label")!).cursor).toBe("pointer");
    await userEvent.click(canvas.getByRole("button", { name: "Titre · one.flac" }));
    await userEvent.click(album);
    expect(clear.querySelector("svg")).toHaveAttribute("stroke-width", "1.6");
    expect(album).toHaveValue("First Album");
    const inset = (field: HTMLElement, action: HTMLElement) => {
      const right = field.getBoundingClientRect().right - action.getBoundingClientRect().right;
      expect(right).toBeGreaterThanOrEqual(0);
      expect(right).toBeLessThanOrEqual(6);
    };
    await userEvent.click(canvas.getByRole("button", { name: "Titre · one.flac" }));
    await userEvent.keyboard("{F2}");
    inset(
      canvas.getByRole("textbox", { name: "Modifier Titre · one.flac" }),
      canvas.getByRole("button", { name: "Effacer Titre · one.flac" }),
    );
    await userEvent.keyboard("{Escape}");
    await userEvent.click(
      canvas.getByText("Valeurs des tags étendus de la sélection", { selector: "summary" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Lire les tags des fichiers" }));
    await canvas.findByRole("button", { name: "ISRC · one.flac" });
    const advancedLabel = canvas.getByText("ISRC", { selector: "label" });
    expect(getComputedStyle(advancedLabel).cursor).toBe("pointer");
    await userEvent.click(advancedLabel);
    inset(
      canvas.getByRole("textbox", { name: "Modifier ISRC · one.flac" }),
      canvas.getByRole("button", { name: "Effacer ISRC · one.flac" }),
    );
    expect(
      parseFloat(getComputedStyle(canvasElement.querySelector(".tag-editor-side")!).paddingBottom),
    ).toBeGreaterThanOrEqual(12);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.tagEditorChecked = "passed";
  },
};

export const EmbeddedPictures: Story = {
  render: Review.render!,
  args: { pictures: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Northern Lights" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter Another Morning" }));
    await userEvent.click(canvas.getByRole("button", { name: /^Sélection \(/ }));
    const section = within(canvas.getByRole("region", { name: "Images intégrées" }));
    const preview = await section.findByRole("button", { name: "Agrandir l’image" });
    expect(await section.findByText(/px · PNG/)).toBeVisible();
    expect(section.getByText("Dans 2 pistes sélectionnées")).toBeVisible();
    expect(section.getByText("1/2")).toBeVisible();
    await userEvent.click(section.getByRole("button", { name: "Image suivante" }));
    expect(section.getByText("2/2")).toBeVisible();
    expect(section.getByText("Dans 1 piste sélectionnée")).toBeVisible();
    await userEvent.click(section.getByRole("combobox", { name: "Type d’image" }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(body.getByRole("option", { name: "Verso de la pochette" }));
    expect(section.queryByRole("button", { name: "Image suivante" })).toBeNull();
    await userEvent.click(await section.findByRole("button", { name: "Agrandir l’image" }));
    const dialog = within(body.getByRole("dialog"));
    expect(dialog.getByRole("heading", { name: "Verso de la pochette" })).toBeVisible();
    expect(await dialog.findByText(/px · PNG/)).toBeVisible();
    await userEvent.click(dialog.getByRole("button", { name: "Fermer la pochette" }));
    expect(body.queryByRole("dialog")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Ne rien sélectionner" }));
    expect(section.queryByRole("button", { name: "Agrandir l’image" })).toBeNull();
    expect(
      section.getByText("Sélectionnez des pistes pour voir leurs images intégrées."),
    ).toBeVisible();
    expect(preview).not.toBeInTheDocument();
    canvasElement.dataset.tagPicturesChecked = "passed";
  },
};

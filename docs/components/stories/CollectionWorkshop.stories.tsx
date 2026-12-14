import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, waitFor, within } from "storybook/test";
import {
  ClassicCollectionForm,
  CollectionCreationView,
} from "../../../src/components/CollectionCreationView";
import { CollectionManagerToolbar } from "../../../src/components/CollectionManagerToolbar";
import { CollectionWorkshopView } from "../../../src/components/CollectionWorkshopView";
import { CollectionWorkshopDialog } from "../../../src/components/CollectionWorkshopDialog";
import { PersonalArtwork } from "../../../src/components/PersonalArtwork";
import {
  randomWorkshopTrack,
  workshopDraw,
  type WorkshopIdea,
} from "../../../src/library/collection-workshop";
import { reorderObjects } from "../../../src/library/object-list";
import { parseCatalogTrack, type CatalogTrack } from "../../../src/library/track-page";
import fixtureCover from "../fixtures/artist-magazine-photo.png";

const fixedTracks = ["Verre fumé", "Cinq heures dix", "Le quai désert", "Trottoirs de pluie"].map(
  (title, index) =>
    parseCatalogTrack({
      reference: `track:sample-${index}`,
      title,
      release: index < 3 ? `release:sample-${index}` : null,
      album_title: index < 3 ? "Nuits électriques" : null,
      disc_no: null,
      track_no: null,
      album_position: null,
      duration_ms: null,
      analysis_available: false,
      spectrum_available: false,
    }),
);

function FixtureArtwork(props: { reference: string }) {
  const [loaded, setLoaded] = createSignal(false);
  return (
    <PersonalArtwork
      reference={props.reference}
      observe={(_reference, visible) => {
        if (visible) setLoaded(true);
      }}
    >
      <div class="artwork real-art">
        <Show when={loaded()}>
          <img src={fixtureCover} alt="" />
        </Show>
      </div>
    </PersonalArtwork>
  );
}

function Scene(props: {
  empty?: boolean;
  exerciseLoading?: boolean;
  refill?: boolean;
  exerciseGenreRetry?: boolean;
  exerciseSaveRetry?: boolean;
}) {
  const [workshop, setWorkshop] = createSignal(false);
  const [mode, setMode] = createSignal<"workshop" | "classic">("workshop");
  const [open, setOpen] = createSignal(false);
  const [kept, setKept] = createSignal(
    new Map(props.empty ? [] : [[fixedTracks[0]!.reference, fixedTracks[0]!]]),
  );
  const [suggested, setSuggested] = createSignal(fixedTracks);
  const matches = () => (props.empty ? 0 : 25);
  const [idea, setIdea] = createSignal<WorkshopIdea>("unplayed");
  const [genre, setGenre] = createSignal("Jazz");
  const [genreError, setGenreError] = createSignal(
    props.exerciseGenreRetry ? "Genres indisponibles" : "",
  );
  const [decade, setDecade] = createSignal("1970");
  const [target, setTarget] = createSignal(10);
  const [created, setCreated] = createSignal("");
  const [saving, setSaving] = createSignal(false);
  const [saveError, setSaveError] = createSignal("");
  const [classicName, setClassicName] = createSignal("");
  const [classicKind, setClassicKind] = createSignal<"smart" | "manual">("smart");
  const [classicRule, setClassicRule] = createSignal("");
  const busy = () => !!props.exerciseLoading && idea() === "favourites";
  function toggle(track: CatalogTrack) {
    const next = new Map(kept());
    if (!next.delete(track.reference)) next.set(track.reference, track);
    setKept(next);
  }
  return (
    <Show
      when={workshop()}
      fallback={
        <CollectionManagerToolbar
          kind="all"
          count={4}
          reverse={false}
          compact={false}
          canCreate
          onKind={() => {}}
          onReverse={() => {}}
          onCompact={() => {}}
          onCreate={() => setWorkshop(true)}
        />
      }
    >
      <CollectionCreationView
        mode={mode()}
        onMode={setMode}
        classic={
          <ClassicCollectionForm
            name={classicName()}
            kind={classicKind()}
            expression={classicRule()}
            freeze={false}
            busy={false}
            error=""
            onName={setClassicName}
            onKind={setClassicKind}
            onExpression={setClassicRule}
            onFreeze={() => {}}
            onSave={() => setCreated(classicName().trim())}
            onCancel={() => setWorkshop(false)}
          />
        }
        workshop={
          <CollectionWorkshopView
            idea={idea()}
            onIdea={setIdea}
            genre={genre()}
            onGenre={setGenre}
            genreNames={genreError() ? [] : ["Jazz"]}
            genreError={genreError()}
            genresBusy={false}
            onRetryGenres={() => setGenreError("")}
            decade={decade()}
            onDecade={setDecade}
            decades={["1970", "1980"]}
            target={target()}
            onTarget={setTarget}
            displayed={props.empty || busy() ? [] : suggested()}
            kept={kept()}
            total={busy() ? undefined : matches()}
            busy={busy()}
            canRedraw={!props.empty}
            error=""
            status=""
            onRetry={() => {}}
            onRedraw={() =>
              setSuggested(
                workshopDraw(
                  props.refill
                    ? [
                        ...fixedTracks,
                        { ...fixedTracks[0]!, reference: "track:spare", title: "Face B" },
                      ]
                    : fixedTracks,
                  suggested(),
                  kept(),
                ),
              )
            }
            onToggle={toggle}
            onMove={(reference, before) => {
              const selection = kept();
              const next = reorderObjects([...selection.keys()], reference, before);
              setKept(new Map(next.map((id) => [id, selection.get(id)!])));
            }}
            onRandom={() => {
              const track = randomWorkshopTrack(suggested(), kept(), () => 0.9);
              if (track) toggle(track);
            }}
            artwork={(track) =>
              track.release ? <FixtureArtwork reference={track.release} /> : undefined
            }
            canPlay={() => true}
            onPlay={() => {}}
            onCreate={() => {
              setSaveError("");
              setOpen(true);
            }}
          />
        }
      />
      <output aria-label="Collection enregistrée">{created()}</output>
      <Show when={open()}>
        <CollectionWorkshopDialog
          source="Local"
          count={kept().size}
          saving={saving()}
          error={saveError()}
          savedHref=""
          onSaved={() => {}}
          onClose={() => setOpen(false)}
          onSave={(name) => {
            if (props.exerciseSaveRetry && name === "Ma pioche") {
              setSaving(true);
              setSaveError("");
              setTimeout(() => {
                setSaveError("Ce nom existe déjà.");
                setSaving(false);
              }, 50);
              return;
            }
            setCreated(`${name} · ${kept().size}`);
            setOpen(false);
          }}
        />
      </Show>
    </Show>
  );
}

const meta = { title: "Library/CollectionWorkshop", component: Scene } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const CreateFromCollections: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    expect(canvas.getByRole("heading", { name: "Créer une collection" })).toBeVisible();
    expect(canvas.queryByRole("button", { name: "Créer une collection" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "En garder une au hasard" }));
    expect(canvas.getByRole("button", { name: "Garder Trottoirs de pluie" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(canvas.getByText("2 / 10 pistes gardées")).toBeVisible();
    const create = canvas.getByRole("button", { name: "Créer la collection" });
    await userEvent.click(create);
    const dialog = page.getByRole("dialog");
    expect(dialog.matches(":modal")).toBe(true);
    const form = within(dialog);
    expect(form.queryByRole("radio")).toBeNull();
    expect(form.getByText("2 pistes gardées")).toBeVisible();
    const name = form.getByRole("textbox", { name: "Nom de la collection" });
    await userEvent.type(name, "é".repeat(129));
    expect(name).toHaveAccessibleDescription(
      "Le nom de la collection doit contenir de 1 à 256 octets.",
    );
    expect(form.getByRole("button", { name: "Créer la collection" })).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, "Ma pioche");
    await userEvent.click(form.getByRole("button", { name: "Créer la collection" }));
    expect(canvas.getByLabelText("Collection enregistrée")).toHaveTextContent("Ma pioche · 2");
    const workshop = canvasElement.querySelector<HTMLElement>(".collection-workshop")!;
    expect(workshop.scrollWidth).toBeLessThanOrEqual(workshop.clientWidth + 1);
    canvasElement.dataset.collectionWorkshopChecked = "passed";
  },
};

export const RetryGenreFilter: Story = {
  args: { exerciseGenreRetry: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    expect(canvas.getByText("Genres indisponibles")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Recharger les genres" }));
    expect(canvas.queryByText("Genres indisponibles")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Genre" }));
    expect(page.getByRole("option", { name: "Jazz" })).toBeVisible();
    await userEvent.keyboard("{Escape}");
    expect(canvas.getByRole("button", { name: "Retirer Verre fumé" })).toBeVisible();
    canvasElement.dataset.genreRetryChecked = "passed";
  },
};

export const RetryWorkshopSave: Story = {
  args: { exerciseSaveRetry: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    await userEvent.click(canvas.getByRole("button", { name: "Créer la collection" }));
    const form = within(page.getByRole("dialog"));
    expect(form.getByText("1 piste gardée")).toBeVisible();
    const name = form.getByRole("textbox", { name: "Nom de la collection" });
    await userEvent.keyboard("Ma pioche{Enter}");
    expect(await form.findByText("Ce nom existe déjà.")).toBeVisible();
    expect(name).toHaveValue("Ma pioche");
    expect(name).toHaveFocus();
    await userEvent.keyboard("{End} bis{Enter}");
    expect(canvas.getByLabelText("Collection enregistrée")).toHaveTextContent("Ma pioche bis · 1");
    canvasElement.dataset.workshopSaveRetryChecked = "passed";
  },
};

export const EmptyWorkshop: Story = {
  args: { empty: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    expect(canvas.getByText("Aucune piste pour cette envie.")).toBeVisible();
    expect(canvas.getByRole("button", { name: "Créer la collection" })).toBeDisabled();
    expect(page.queryByRole("dialog")).toBeNull();
    canvasElement.dataset.emptyCollectionWorkshopChecked = "passed";
  },
};

export const ClassicCreationValidation: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    await userEvent.click(canvas.getByText("Classique", { exact: true }));
    const form = within(canvas.getByRole("form", { name: "Création classique" }));
    const name = form.getByRole("textbox", { name: "Nom de la collection" });
    const rule = form.getByRole("textbox", { name: "Règle Aède" });
    const save = form.getByRole("button", { name: "Enregistrer la collection" });
    await userEvent.type(name, "  ");
    await userEvent.type(rule, "genre:Jazz");
    expect(save).toBeDisabled();
    await userEvent.clear(name);
    await userEvent.type(name, "é".repeat(129));
    expect(save).toBeDisabled();
    expect(name).toHaveAccessibleDescription(
      "Le nom de la collection doit contenir de 1 à 256 octets.",
    );
    await userEvent.clear(name);
    await userEvent.type(name, "  Jazz  ");
    await userEvent.clear(rule);
    await userEvent.type(rule, " ");
    expect(save).toBeDisabled();
    await userEvent.type(rule, "genre:Jazz");
    await userEvent.click(save);
    expect(canvas.getByLabelText("Collection enregistrée")).toHaveTextContent("Jazz");
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(form.getByRole("combobox", { name: "Mode de la collection" }));
    await userEvent.click(page.getByRole("option", { name: "Manuelle — contenu choisi" }));
    expect(form.queryByRole("textbox", { name: "Règle Aède" })).toBeNull();
    expect(save).toBeEnabled();
    canvasElement.dataset.classicCreationChecked = "passed";
  },
};

export const RedrawFillsVacantSlots: Story = {
  args: { refill: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    const draw = within(canvas.getByRole("region", { name: "La pioche" }));
    const original = draw.getAllByRole("heading", { level: 3 });
    await userEvent.click(draw.getByRole("button", { name: "Piocher à nouveau" }));
    const replaced = draw.getAllByRole("heading", { level: 3 });
    expect(replaced[0]).toHaveTextContent("Face B");
    expect(replaced.slice(1)).toEqual(original.slice(1));
    const kept = within(canvas.getByRole("region", { name: "Pistes gardées" }));
    expect(kept.getByText("Verre fumé")).toBeVisible();
    canvasElement.dataset.redrawFillsVacantSlotsChecked = "passed";
  },
};

export const ReorderKeptTracks: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    await userEvent.click(canvas.getByRole("button", { name: "Garder Cinq heures dix" }));
    await userEvent.click(canvas.getByRole("button", { name: "Garder Le quai désert" }));
    const list = within(canvas.getByRole("region", { name: "Pistes gardées" }));
    const titles = () => list.getAllByRole("listitem").map((row) => row.textContent?.trim());
    const last = list.getAllByRole("listitem").at(-1)!;
    expect(getComputedStyle(last).borderBlockEndWidth).toBe("0px");
    const remove = list.getByRole("button", { name: "Retirer Cinq heures dix" });
    expect(getComputedStyle(remove).borderInlineStartWidth).toBe("0px");
    const grip = list.getByRole("button", { name: "Déplacer Cinq heures dix" });
    expect(grip.getBoundingClientRect().right).toBeLessThan(
      list.getByText("Cinq heures dix", { exact: true }).getBoundingClientRect().left,
    );
    grip.focus();
    await userEvent.keyboard("{ArrowUp}");
    expect(titles()).toEqual(["Cinq heures dix", "Verre fumé", "Le quai désert"]);
    expect(grip).toHaveFocus();
    await userEvent.click(remove);
    expect(titles()).toEqual(["Verre fumé", "Le quai désert"]);
    await userEvent.click(canvas.getByRole("button", { name: "Garder Cinq heures dix" }));
    canvasElement.dataset.keptReorderChecked = "passed";
  },
};

export const RedrawExcludesKeptTracks: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    const remaining = canvas.getByRole("region", { name: "La pioche" });
    const draw = within(remaining);
    const kept = within(canvas.getByRole("region", { name: "Pistes gardées" }));
    await userEvent.click(draw.getByRole("button", { name: "Garder Cinq heures dix" }));
    const redraw = draw.getByRole("button", { name: "Piocher à nouveau" });
    await userEvent.click(redraw);
    expect(draw.getAllByRole("heading", { level: 3 }).map((node) => node.textContent)).toEqual([
      "Le quai désert",
      "Trottoirs de pluie",
    ]);
    expect(kept.getAllByRole("listitem")).toHaveLength(2);
    await userEvent.click(draw.getByRole("button", { name: "Garder Le quai désert" }));
    await userEvent.click(draw.getByRole("button", { name: "Garder Trottoirs de pluie" }));
    await userEvent.click(redraw);
    expect(draw.queryAllByRole("heading", { level: 3 })).toHaveLength(0);
    expect(draw.getByText("Aucune nouvelle suggestion pour cette envie.")).toBeVisible();
    expect(kept.getAllByRole("listitem")).toHaveLength(4);
    canvasElement.dataset.redrawExcludesKeptChecked = "passed";
  },
};

export const ResponsiveCovers: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    const grid = canvasElement.querySelector<HTMLElement>(".workshop-records")!;
    const firstCover = grid.querySelector<HTMLElement>(".workshop-cover")!;
    firstCover.scrollIntoView({ block: "nearest" });
    await waitFor(() => {
      const image = firstCover.querySelector("img");
      expect(image?.naturalWidth).toBeGreaterThan(0);
    });
    const coverBox = firstCover.getBoundingClientRect();
    const imageBox = firstCover.querySelector("img")!.getBoundingClientRect();
    expect(Math.abs(coverBox.width - imageBox.width)).toBeLessThan(1);
    expect(Math.abs(coverBox.height - imageBox.height)).toBeLessThan(1);
    expect(grid.lastElementChild?.querySelector(".workshop-cover > svg")).toBeVisible();

    try {
      grid.style.width = "310px";
      const narrow = Array.from(grid.children, (card) => card.getBoundingClientRect());
      expect(narrow[0]!.width).toBe(310);
      expect(narrow[1]!.top).toBeGreaterThan(narrow[0]!.top);

      grid.style.width = "560px";
      const wide = Array.from(grid.children, (card) => card.getBoundingClientRect());
      expect(wide[0]!.width).toBeGreaterThanOrEqual(176);
      expect(wide[2]!.top).toBe(wide[0]!.top);
      expect(wide[3]!.top).toBeGreaterThan(wide[0]!.top);
      expect(grid.scrollWidth).toBeLessThanOrEqual(grid.clientWidth + 1);
    } finally {
      grid.style.removeProperty("width");
    }
    canvasElement.dataset.workshopCoversChecked = "passed";
  },
};

export const CreationModesAndProgress: Story = {
  args: { exerciseLoading: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Créer une collection" }));
    const title = canvas.getByRole("heading", { name: "Créer une collection" });
    const header = title.parentElement!;
    const headerBox = header.getBoundingClientRect();
    const titleBox = title.getBoundingClientRect();
    const controlsBox = header.querySelector(".workshop-nav")!.getBoundingClientRect();
    expect(Math.abs(titleBox.right - headerBox.right)).toBeLessThan(1);
    if (headerBox.width >= 730) {
      expect(titleBox.left).toBeGreaterThan(controlsBox.right);
      expect(
        Math.abs(titleBox.top + titleBox.bottom - controlsBox.top - controlsBox.bottom),
      ).toBeLessThan(2);
    } else if (headerBox.width <= 320) {
      expect(titleBox.top).toBeGreaterThan(controlsBox.bottom);
    }
    const draw = canvas.getByRole("button", { name: "Piocher à nouveau" });
    const filter = canvas.getByRole("button", { name: "Filtre des pistes : Jamais écoutés" });
    await userEvent.click(filter);
    expect(filter).toHaveTextContent("Toutes les pistes");
    await userEvent.click(filter);
    expect(filter).toHaveTextContent("Coups de cœur");
    expect(draw).toHaveAttribute("aria-busy", "true");
    const spinner = draw.querySelector(".spinner")!;
    const buttonBox = draw.getBoundingClientRect();
    const spinnerBox = spinner.getBoundingClientRect();
    expect(spinnerBox.width).toBeGreaterThan(0);
    expect(spinnerBox.left).toBeGreaterThan(buttonBox.left);
    expect(spinnerBox.right).toBeLessThan(buttonBox.right);
    expect(
      Math.abs((spinnerBox.top + spinnerBox.bottom - buttonBox.top - buttonBox.bottom) / 2),
    ).toBeLessThan(1);
    expect(canvasElement.querySelector(".page-loader")).toBeNull();

    await userEvent.click(filter);
    expect(filter).toHaveTextContent("Jamais écoutés");
    await userEvent.click(filter);
    expect(draw).not.toHaveAttribute("aria-busy");
    const keep = canvas.getByRole("button", { name: "Garder Cinq heures dix" });
    const play = canvas.getByRole("button", { name: "Écouter Cinq heures dix" });
    expect(play.getBoundingClientRect().left).toBeGreaterThan(keep.getBoundingClientRect().left);
    await userEvent.click(keep);
    await userEvent.tab();
    expect(play).toHaveFocus();
    const playStyle = getComputedStyle(play);
    expect(playStyle.borderTopColor).toBe(playStyle.color);

    const modes = within(canvas.getByRole("radiogroup", { name: "Mode de création" }));
    const classic = modes.getByRole("radio", { name: "Classique" });
    const workshop = modes.getByRole("radio", { name: "Atelier" });
    const classicLabel = modes.getByText("Classique", { exact: true });
    const workshopLabel = modes.getByText("Atelier", { exact: true });
    await userEvent.click(classicLabel);
    expect(classic).toBeChecked();
    expect(canvas.getByRole("heading", { name: "Créer une collection" })).toBe(title);
    expect(canvas.queryByRole("button", { name: /Filtre des pistes/ })).toBeNull();
    const name = canvas.getByRole("textbox", { name: "Nom de la collection" });
    await userEvent.type(name, "Nouvelle collection");
    await userEvent.click(workshopLabel);
    expect(workshop).toBeChecked();
    expect(keep).toHaveAttribute("aria-pressed", "true");
    expect(filter).toHaveTextContent("Toutes les pistes");
    await userEvent.click(classicLabel);
    expect(name).toHaveValue("Nouvelle collection");
    await userEvent.keyboard("{ArrowLeft}");
    expect(workshop).toBeChecked();
    expect(canvas.queryByRole("textbox", { name: "Nom de la collection" })).toBeNull();
    canvasElement.dataset.creationModesChecked = "passed";
  },
};

import type { ParentalPolicy } from "../../../src/library/parental-controls";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createMemo, createSignal, Show } from "solid-js";
import { expect, fireEvent, userEvent, within } from "storybook/test";
import {
  defaultParentalPolicy,
  parseParentalPolicy,
  parentalPolicyStamp,
} from "../../../src/library/parental-controls";
import { ParentalPolicyForm } from "../../../src/components/ParentalPolicyForm";
import { QueueAddView } from "../../../src/components/QueueAddView";
import { ParentalContentSelection } from "../../../src/components/ParentalContentSelection";
import { changeParentalContent, parentalContent } from "../../../src/library/parental-content";
import type { QueueCategory, QueueSearchItem } from "../../../src/library/queue-search";
import { engineReference } from "../../../src/library/sources";
import { Feedback } from "../../../src/components/Feedback";
function Demo(props: { busy: boolean; local: boolean; readOnly?: boolean; indexed?: boolean }) {
  const initial: ParentalPolicy = {
    ...defaultParentalPolicy("Europe/Paris"),
    enabled: true,
    blocked_albums: [],
    blocked_tracks: [],
    hidden_menus: [],
    days: Array.from({ length: 7 }, () => ({
      windows: [{ start_minute: 1020, end_minute: 1200 }],
      limit_seconds: 3600,
    })),
    week_limit_seconds: 18000,
  };
  const [policy, setPolicy] = createSignal(initial),
    [saved, setSaved] = createSignal(initial),
    [error, setError] = createSignal("");
  const source = () => (props.local ? ("local" as const) : ("server" as const));
  const artists = createMemo(() =>
    ["Northern Ensemble", "Été", "Other-source Group"].map((name, i) => ({
      reference: `artist:@phemios/${i === 2 ? (props.local ? "server" : "local") : source()}/${i}`,
      name,
      genre: "Rock",
      country: "Example",
      biography: "",
      artwork: false,
      searchFields: ["11111111-2222-4333-8444-b13900000000"],
    })),
  );
  const albums = createMemo(() =>
    artists().map((artist, index) => ({
      reference: artist.reference.replace("artist:", "release:"),
      title: `Album ${index}`,
      artist: artist.reference,
      year: 2000,
      compilation: false,
      tags: [],
    })),
  );
  const [query, setQuery] = createSignal(""),
    [category, setCategory] = createSignal<QueueCategory>("all");
  const rows = createMemo<QueueSearchItem[]>(() => [
    ...artists()
      .slice(0, 2)
      .map((a) => ({
        key: a.reference,
        reference: a.reference,
        category: "artists" as const,
        title: a.name,
        detail: "Artiste",
        source: source(),
      })),
    ...albums()
      .slice(0, 2)
      .map((a) => ({
        key: a.reference,
        reference: a.reference,
        category: "albums" as const,
        title: a.title,
        detail: "Album",
        source: source(),
      })),
    {
      key: "track",
      reference: `track:@phemios/${source()}/example`,
      category: "tracks" as const,
      title: "Example song",
      detail: "Piste",
      source: source(),
    },
  ]);
  const label = (ref: string) =>
    rows().find((row) => engineReference(row.reference!, source()) === ref)?.title ?? ref;
  const filtered = () =>
    rows().filter(
      (row) =>
        (category() === "all" || row.category === category()) &&
        row.title
          .normalize("NFD")
          .replace(/\p{M}/gu, "")
          .toLowerCase()
          .includes(query().toLowerCase()),
    );
  return (
    <section class="settings-page">
      <div class="settings-card settings-parental">
        <h2>Contrôle parental · Example account</h2>
        <ParentalPolicyForm
          policy={policy()}
          contentPicker={
            <ParentalContentSelection
              policy={policy()}
              disabled={props.busy || !!props.readOnly}
              label={label}
              onChange={setPolicy}
            >
              <QueueAddView
                title="Ajouter des éléments à masquer"
                categories={["all", "artists", "albums", "tracks"]}
                category={category()}
                query={query()}
                rows={filtered()}
                loading={false}
                pending=""
                added=""
                error=""
                more={false}
                offset={0}
                origins={false}
                disabled={(row) =>
                  props.busy || props.readOnly
                    ? "Modification indisponible."
                    : parentalContent(policy()).includes(engineReference(row.reference!, source()))
                      ? "Déjà masqué"
                      : ""
                }
                actionLabel={(row) => `Masquer ${row.title}`}
                onQuery={setQuery}
                onCategory={setCategory}
                onOffset={() => {}}
                onRefresh={() => {}}
                onCancel={() => {}}
                onAdd={(row) =>
                  setPolicy(
                    changeParentalContent(
                      policy(),
                      engineReference(row.reference!, source()),
                      true,
                    ),
                  )
                }
              />
            </ParentalContentSelection>
          }
          busy={props.busy}
          readOnly={props.readOnly ?? false}
          dirty={parentalPolicyStamp(policy()) !== parentalPolicyStamp(saved())}
          onChange={setPolicy}
          onReset={() => setPolicy(saved())}
          onSave={() => {
            try {
              const value = parseParentalPolicy(policy());
              setSaved(value);
              setError("");
            } catch (failure) {
              setError(String(failure));
            }
          }}
        />
        <Feedback error message={error()} />
        <output aria-label="Saved policy">{JSON.stringify(saved())}</output>
        <Show when={props.busy}>
          <span role="status">Saving</span>
        </Show>
      </div>
    </section>
  );
}
const meta = {
  title: "Settings/ParentalControls",
  component: Demo,
  args: { busy: false, local: false },
} satisfies Meta<typeof Demo>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ConfigureAccount: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByText("Other-source Group")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Masquer Northern Ensemble" }));
    expect(canvas.getByRole("button", { name: "Masquer Northern Ensemble" })).toBeDisabled();
    expect(canvas.getByRole("button", { name: "Rendre visible Northern Ensemble" })).toBeEnabled();
    await userEvent.type(
      canvas.getByRole("searchbox", { name: "Rechercher dans la bibliothèque" }),
      "ete",
    );
    expect(canvas.getByRole("button", { name: "Masquer Été" })).toBeVisible();
    expect(canvas.queryByRole("button", { name: "Masquer Northern Ensemble" })).toBeNull();
    await userEvent.clear(
      canvas.getByRole("searchbox", { name: "Rechercher dans la bibliothèque" }),
    );
    await userEvent.type(
      canvas.getByRole("searchbox", { name: "Rechercher dans la bibliothèque" }),
      "13",
    );
    expect(canvas.getByText("Aucun résultat dans cette sélection.")).toBeVisible();
    await userEvent.click(canvas.getByRole("checkbox", { name: "Autoriser les radios Internet" }));
    fireEvent.input(canvas.getByRole("spinbutton", { name: "Maximum par semaine" }), {
      target: { value: "0" },
    });
    fireEvent.change(canvas.getByLabelText("Début · Lundi · 1"), { target: { value: "18:00" } });
    await userEvent.click(
      canvas.getByRole("button", { name: "Supprimer la plage · Dimanche · 1" }),
    );
    await userEvent.type(
      canvas.getByRole("textbox", { name: "Flux RSS à masquer" }),
      "https://example.invalid/blocked.xml",
    );
    await userEvent.keyboard("{Enter}");
    expect(canvas.getByText("https://example.invalid/blocked.xml", { exact: true })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Enregistrer" }));
    const value = JSON.parse(canvas.getByLabelText("Saved policy").textContent!);
    expect(value.blocked_artists).toEqual(["artist:0"]);
    expect(value.radio_allowed).toBe(false);
    expect(value.week_limit_seconds).toBe(0);
    expect(value.days[0].windows[0].start_minute).toBe(1080);
    expect(value.days[6].windows).toEqual([]);
    expect(value.blocked_podcasts).toEqual(["https://example.invalid/blocked.xml"]);
    expect(canvas.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
    canvasElement.dataset.parentalConfigured = "passed";
  },
};
export const AlbumAndMenus: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const album = canvas.getByRole("searchbox", { name: "Rechercher dans la bibliothèque" });
    await userEvent.type(album, "Album 1");
    expect(canvas.queryByRole("button", { name: "Masquer Album 0" })).toBeNull();
    expect(canvas.queryByRole("button", { name: "Masquer Album 2" })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Masquer Album 1" }));
    const menus = within(canvas.getByRole("group", { name: "Menus masqués" }));
    await userEvent.click(menus.getByRole("checkbox", { name: "Streaming" }));
    const radio = canvas.getByRole("checkbox", { name: "Autoriser les radios Internet" });
    await userEvent.click(radio);
    const monday = canvas.getByRole("spinbutton", { name: "Maximum · Lundi" });
    fireEvent.input(monday, { target: { value: "30" } });
    await userEvent.click(canvas.getByRole("button", { name: "Enregistrer" }));
    const value = JSON.parse(canvas.getByLabelText("Saved policy").textContent!);
    expect(value.blocked_albums).toEqual(["release:1"]);
    expect(value.hidden_menus).toEqual(["streaming"]);
    expect(value.radio_allowed).toBe(false);
    expect(value.days[0].limit_seconds).toBe(1800);
    expect(value.days[1].limit_seconds).toBe(3600);
    expect(canvas.getByRole("button", { name: "Rendre visible Album 1" })).toBeEnabled();
    const action = canvas.getByRole("button", { name: "Rendre visible Album 1" });
    const row = action.closest(".library-picker-row")!;
    expect(action.scrollWidth).toBeLessThanOrEqual(action.clientWidth);
    expect(action.getBoundingClientRect().right).toBeLessThanOrEqual(
      row.getBoundingClientRect().right,
    );
    expect(action.getBoundingClientRect().left).toBeGreaterThanOrEqual(
      row.querySelector(".queue-add-description")!.getBoundingClientRect().right,
    );
    canvasElement.dataset.albumAndMenusChecked = "passed";
  },
};
export const LocalIdentity: Story = { ...ConfigureAccount, args: { local: true } };
export const Saving: Story = {
  args: { busy: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(
      canvas.getByRole("checkbox", { name: "Activer le contrôle parental pour ce compte" }),
    ).toBeDisabled();
    expect(canvas.getByRole("button", { name: "Masquer Northern Ensemble" })).toBeDisabled();
    expect(canvas.getByRole("button", { name: "Enregistrer" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(canvas.getByRole("button", { name: "Annuler les modifications" })).toBeDisabled();
  },
};
export const ClosedAndUnlimited: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Supprimer la plage · Lundi · 1" }));
    await userEvent.click(canvas.getByRole("button", { name: "Ajouter une plage · Lundi" }));
    fireEvent.change(canvas.getByLabelText("Fin · Lundi · 1"), { target: { value: "00:00" } });
    fireEvent.input(canvas.getByRole("spinbutton", { name: "Maximum · Lundi" }), {
      target: { value: "" },
    });
    await userEvent.click(canvas.getByRole("button", { name: "Enregistrer" }));
    const value = JSON.parse(canvas.getByLabelText("Saved policy").textContent!);
    expect(value.days[0].windows).toEqual([{ start_minute: 480, end_minute: 1440 }]);
    expect(value.days[0].limit_seconds).toBeNull();
  },
};

export const LockedByAnotherAdministrator: Story = {
  args: { readOnly: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    for (const control of canvasElement.querySelectorAll("input, button, select"))
      expect(control).toBeDisabled();
    expect(canvas.queryByRole("status", { name: "Saving" })).toBeNull();
    expect(canvas.getByRole("checkbox", { name: "Autoriser les podcasts" })).toBeChecked();
  },
};

export const SQLiteCatalogue: Story = {
  ...ConfigureAccount,
  args: { indexed: true },
};

export const TrackRestriction: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Masquer Example song" }));
    await userEvent.click(canvas.getByRole("button", { name: "Enregistrer" }));
    expect(JSON.parse(canvas.getByLabelText("Saved policy").textContent!).blocked_tracks).toEqual([
      "track:example",
    ]);
    await userEvent.click(canvas.getByRole("button", { name: "Rendre visible Example song" }));
    await userEvent.click(canvas.getByRole("button", { name: "Enregistrer" }));
    expect(JSON.parse(canvas.getByLabelText("Saved policy").textContent!).blocked_tracks).toEqual(
      [],
    );
  },
};

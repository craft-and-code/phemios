import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { LyricsVersionDialog } from "../../../src/components/LyricsVersionDialog";
import { LyricsIcon, lyricsTimingLabel } from "../../../src/components/LyricsIcon";
import { QueueTrackLeading } from "../../../src/components/QueueTrackLeading";

function Scene() {
  const [open, setOpen] = createSignal(false);
  const [chosen, setChosen] = createSignal<number>();
  return (
    <>
      <button onClick={() => setOpen(true)}>Choisir</button>
      <Show when={open()}>
        <LyricsVersionDialog
          versions={[
            { id: 10, album: "Édition originale", duration_secs: 120, first_cue_ms: 15000 },
            {
              id: 20,
              album: "Réédition avec un nom suffisamment long pour la fenêtre étroite",
              duration_secs: 121,
              first_cue_ms: 18000,
            },
          ]}
          onChoose={(id) => {
            setChosen(id);
            setOpen(false);
          }}
          onClose={() => setOpen(false)}
        />
      </Show>
      <output aria-label="Version retenue">{chosen() ?? "Aucune"}</output>
    </>
  );
}
const meta = { title: "Playback/LyricsVersions", component: Scene } satisfies Meta<typeof Scene>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Closed: Story = {};
export const Choice: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      launch = canvas.getByRole("button", { name: "Choisir" }),
      result = canvas.getByLabelText("Version retenue");
    await userEvent.click(launch);
    let dialog = within(document.body).getByRole("dialog", {
      name: "Choisir la version des paroles",
    });
    let select = within(dialog).getByRole("combobox");
    expect(select).toHaveFocus();
    expect(
      within(dialog).getByRole("button", { name: "Télécharger cette version" }),
    ).toBeDisabled();
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
    expect(launch).toHaveFocus();
    await userEvent.click(launch);
    dialog = within(document.body).getByRole("dialog");
    select = within(dialog).getByRole("combobox");
    const bounds = dialog.getBoundingClientRect();
    expect(bounds.left).toBeGreaterThan(0);
    expect(bounds.right).toBeLessThan(window.innerWidth);
    expect(select.getBoundingClientRect().right).toBeLessThan(bounds.right);
    await userEvent.click(select);
    await userEvent.click(within(dialog).getByRole("option", { name: /Version 2/ }));
    expect(result).toHaveTextContent("Aucune");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Télécharger cette version" }),
    );
    expect(result).toHaveTextContent("20");
    result.dataset.lyricsVersionChecked = "passed";
  },
};

export const Timing: Story = {
  render: () => {
    const [expanded, setExpanded] = createSignal(false);
    return (
      <>
        <button
          class="icon-button quiet"
          type="button"
          aria-label={lyricsTimingLabel(true)}
          aria-expanded={expanded()}
          onClick={() => setExpanded(!expanded())}
        >
          <LyricsIcon synced />
        </button>
        <button class="icon-button quiet" type="button" aria-label={lyricsTimingLabel(false)}>
          <LyricsIcon synced={false} />
        </button>
        <button class="icon-button quiet" type="button" aria-label={lyricsTimingLabel(undefined)}>
          <LyricsIcon />
        </button>
        <Show when={expanded()}>
          <p>Paroles de la piste de test</p>
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const timed = canvas.getByRole("button", { name: "Paroles synchronisées" });
    const plain = canvas.getByRole("button", { name: "Paroles non synchronisées" });
    const unknown = canvas.getByRole("button", { name: "Synchronisation à vérifier" });
    const glyph = (button: HTMLElement) => button.querySelector("svg")?.innerHTML;
    expect(new Set([glyph(timed), glyph(plain), glyph(unknown)]).size).toBe(3);
    const before = glyph(timed);
    await userEvent.click(timed);
    expect(canvas.getByText("Paroles de la piste de test")).toBeVisible();
    expect(glyph(timed)).toBe(before);
    expect(timed.getBoundingClientRect().width).toBe(unknown.getBoundingClientRect().width);
    timed.dataset.lyricsTimingChecked = "passed";
  },
};

export const RetainedTiming: Story = {
  render: () => {
    const [view, open] = createSignal<"Album" | "Piste" | "File">("Album");
    const [synchronized, confirm] = createSignal<boolean>();
    return (
      <>
        <button onClick={() => open("Album")}>Album</button>
        <button onClick={() => open("Piste")}>Piste</button>
        <button onClick={() => open("File")}>File</button>
        <Show when={view()} keyed>
          {(current) =>
            current === "File" ? (
              <QueueTrackLeading
                position={2}
                total={8}
                synced={synchronized()}
                available={true}
                busy={false}
                disabled={false}
                onAction={() => undefined}
              />
            ) : (
              <button
                class="icon-button quiet"
                type="button"
                aria-label={lyricsTimingLabel(synchronized())}
                onClick={() => confirm(true)}
              >
                <LyricsIcon synced={synchronized()} />
              </button>
            )
          }
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Synchronisation à vérifier" }));
    const button = () => canvas.getByRole("button", { name: "Paroles synchronisées" });
    const glyph = button().querySelector("svg")?.innerHTML;
    await userEvent.click(canvas.getByRole("button", { name: "Piste" }));
    expect(button().querySelector("svg")?.innerHTML).toBe(glyph);
    await userEvent.click(canvas.getByRole("button", { name: "File" }));
    const queued = canvas.getByRole("img", { name: "Paroles synchronisées" });
    expect(queued.querySelector("svg")?.innerHTML).toBe(glyph);
    await userEvent.click(canvas.getByRole("button", { name: "Album" }));
    expect(button().querySelector("svg")?.innerHTML).toBe(glyph);
    button().dataset.lyricsTimingChecked = "passed";
  },
};

export const FirstLookup: Story = {
  render: () => {
    const [busy, setBusy] = createSignal(false),
      [versions, setVersions] =
        createSignal<readonly import("../../../src/library/lyrics-versions").LyricsVersion[]>();
    return (
      <QueueTrackLeading
        position={1}
        total={2}
        available={false}
        busy={busy()}
        disabled={false}
        versions={versions()}
        onChoose={() => {}}
        onAction={async () => {
          setBusy(true);
          await new Promise<void>((resolve) => setTimeout(resolve, 30));
          setVersions([
            { id: 10, album: "Original", duration_secs: 120 },
            { id: 20, album: "Live", duration_secs: 121 },
          ]);
          setBusy(false);
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    await userEvent.click(
      within(canvasElement).getByRole("button", { name: "Télécharger les paroles" }),
    );
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Choisir la version des paroles",
    });
    expect(dialog).toBeVisible();
    await userEvent.click(within(dialog).getByRole("button", { name: "Annuler" }));
  },
};

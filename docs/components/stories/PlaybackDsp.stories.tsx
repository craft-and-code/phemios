import { ActionButton } from "../../../src/components/ActionButton";
import "../../../src/components/PlaybackCoverDetails.css";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, fireEvent, userEvent, within, waitFor } from "storybook/test";
import { PlaybackDspView } from "../../../src/components/PlaybackDspView";
import { PlaybackDspBasics } from "../../../src/components/PlaybackDspBasics";
import { PlaybackVisualControls } from "../../../src/components/PlaybackVisualControls";
import { PlaybackViewActions } from "../../../src/components/PlaybackViewActions";
import { EqualizerEditor, PresetLibrary, ProfileEditor } from "../../../packages/ui";
import { createEqualizerLabels } from "../../../src/components/equalizer-labels";
import { presetLabels } from "../../../src/components/preset-labels";
import { defaultDspSettings } from "../../../src/library/audio-preferences";
import type { PlaybackPresentation } from "../../../src/visualizer/layers";
import fixtures from "../fixtures/equalizer-views.json";
const meta = {
  title: "Media/PlaybackDsp",
  args: { blocked: false },
  parameters: { layout: "fullscreen" },
} satisfies Meta<{ blocked: boolean; width?: number }>;
export default meta;
type Story = StoryObj<{ blocked: boolean; width?: number }>;
export const Workspace: Story = {
  render: (args) => {
    const [scene, setScene] = createSignal<PlaybackPresentation>("dsp"),
      [enabled, setEnabled] = createSignal(!args.blocked),
      [settings, setSettings] = createSignal({ ...defaultDspSettings }),
      [crossfade, setCrossfade] = createSignal(0),
      [expanded, setExpanded] = createSignal(false);
    const labels = createEqualizerLabels();
    return (
      <>
        <style>{`.component-frame:has(> main > .playback-page) { max-width: none; padding: 0; border: 0; }`}</style>
        <main
          style={{
            height: "min(800px, 100dvh)",
            width: args.width ? `${args.width}px` : "100%",
          }}
        >
          <section class="playback-page" classList={{ "is-immersive": expanded() }}>
            <div class="playback-main">
              <PlaybackViewActions
                expanded={expanded()}
                queue={false}
                onExpand={() => setExpanded(!expanded())}
                onQueue={() => {}}
              >
                <Show when={scene() === "dsp"}>
                  <ActionButton
                    type="button"
                    icon="refresh"
                    class="dsp-reset"
                    aria-label="Réinitialiser"
                    onClick={() => {
                      setSettings({ ...defaultDspSettings });
                      setCrossfade(0);
                    }}
                  >
                    Réinitialiser
                  </ActionButton>
                </Show>
              </PlaybackViewActions>
              <div class="playback-stage">
                <PlaybackVisualControls
                  scene={scene()}
                  lyricsVisible={false}
                  synced={undefined}
                  spectrum={false}
                  barStyle="gradient"
                  bandsAvailable
                  onScene={setScene}
                  onLyrics={() => {}}
                  onBands={() => {}}
                />
                <Show
                  when={scene() === "dsp"}
                  fallback={<div class="playback-idle">Example playback presentation</div>}
                >
                  <PlaybackDspView
                    enabled={enabled()}
                    unavailable={
                      enabled()
                        ? ""
                        : "Le DSP est désactivé pour cette sortie. Activez le mode DSP pour appliquer ces réglages."
                    }
                    canActivate={!enabled()}
                    onActivate={() => setEnabled(true)}
                    basics={
                      <PlaybackDspBasics
                        value={settings()}
                        crossfade={crossfade()}
                        disabled={!enabled()}
                        onChange={setSettings}
                        onCrossfade={setCrossfade}
                      />
                    }
                    presets={
                      <PresetLibrary
                        value="fictional-owner"
                        disabled={!enabled()}
                        labels={presetLabels()}
                        read={async () => JSON.stringify(fixtures[0]!.document)}
                        commit={() => {}}
                        call={async () =>
                          JSON.stringify({
                            version: 1,
                            revision: 1,
                            presets: [{ id: "flat", name: "Neutral", readonly: true }],
                          })
                        }
                      />
                    }
                    editor={
                      <EqualizerEditor
                        initiallyOpen
                        scope="fictional-owner"
                        disabled={!enabled()}
                        read={async () => JSON.stringify(fixtures[0]!.document)}
                        inspect={async () => JSON.stringify(fixtures[0]!.view)}
                        operate={async () => {
                          throw Error(
                            "Recorded preview: native Aède is required to process arbitrary edits.",
                          );
                        }}
                        commit={() => {}}
                        label={labels}
                      />
                    }
                    impulse={
                      <details>
                        <summary>Réponse de correction WAV</summary>
                        <p>Un filtre de correction préparé pour le système d’écoute.</p>
                      </details>
                    }
                    document={
                      <ProfileEditor
                        read={async () => JSON.stringify(fixtures[0]!.document)}
                        validate={async (text) => text}
                        commit={() => {}}
                        disabled={!enabled()}
                        labels={{
                          title: "Document JSON du profil — avancé",
                          load: "Charger le profil courant",
                          apply: "Appliquer à la lecture",
                          import: "Importer un profil JSON",
                        }}
                      />
                    }
                    album={
                      <details class="album-dsp-settings">
                        <summary>Profil DSP de l’album · Horizons</summary>
                        <p>Correction personnelle EQ et gain, propre à cette édition.</p>
                      </details>
                    }
                  />
                </Show>
              </div>
            </div>
          </section>
        </main>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const button = c.getByRole("button", { name: "Réglages DSP" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    const position = button.getBoundingClientRect();
    await userEvent.click(c.getByRole("button", { name: "Pochette et détails de lecture" }));
    expect(canvasElement.querySelector(".playback-dsp-workspace")).toBeNull();
    expect(Math.abs(button.getBoundingClientRect().top - position.top)).toBeLessThan(1);
    await userEvent.click(button);
    const workspace = canvasElement.querySelector(".playback-dsp-workspace")!;
    await waitFor(() => expect(workspace.querySelector(".equalizer-curve svg")).not.toBeNull());
    const bass = c.getByRole("slider", { name: /^Graves/ });
    fireEvent.input(bass, { target: { value: "2.5" } });
    expect(c.getByText("2.5 dB")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Réinitialiser" }));
    expect(bass).toHaveValue("0");
    expect(workspace.scrollWidth).toBeLessThanOrEqual(workspace.clientWidth + 1);
    expect(Math.abs(button.getBoundingClientRect().left - position.left)).toBeLessThan(1);
    const reset = c.getByRole("button", { name: "Réinitialiser" }),
      expand = c.getByRole("button", { name: "Afficher la vue Lecture en plein écran" });
    const rb = reset.getBoundingClientRect(),
      eb = expand.getBoundingClientRect();
    expect(Math.abs(rb.top + rb.height / 2 - eb.top - eb.height / 2)).toBeLessThan(1);
    expect(c.queryByText("Mode DSP sélectionné")).toBeNull();
    const content = workspace.querySelector(".dsp-workspace-content")!;
    expect(content.scrollHeight).toBeGreaterThan(content.clientHeight);
    const heading = c.getByRole("heading", { name: "Réglages DSP", level: 1 });
    expect(heading.querySelector("svg")).toBeNull();
    const card = content.querySelector(".dsp-workspace-card")!.getBoundingClientRect();
    const bounds = content.getBoundingClientRect();
    expect(bounds.right - card.right).toBeGreaterThanOrEqual(12);
    expect(Math.abs(bounds.right - workspace.getBoundingClientRect().right)).toBeLessThan(1);
    c.getByText("Casque, protection et enchaînements").click();
    expect(
      c.getByRole("checkbox", { name: "Protection true peak et marge préventive" }),
    ).toBeEnabled();
    c.getByText("Casque, protection et enchaînements").click();
    const actions = canvasElement.querySelector(".playback-view-actions")!;
    expect(content.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      actions.getBoundingClientRect().bottom,
    );
    const advanced = [
      "Crossfeed, convolution et protection",
      "Correction acoustique guidée",
      "Canaux source avant affectation des sorties",
    ];
    for (const title of advanced) c.getByText(title).click();
    expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth + 1);
    for (const title of advanced) c.getByText(title).click();
    const page = canvasElement.querySelector(".playback-page")!;
    const main = page.parentElement!;
    const initial = button.getBoundingClientRect().top;
    expect(getComputedStyle(main).overflowY).toBe("clip");
    main.scrollTop = 120;
    page.scrollTop = 120;
    content.scrollTop = 120;
    expect(content.scrollTop).toBeGreaterThan(0);
    expect(main.scrollTop).toBe(0);
    expect(page.scrollTop).toBe(0);
    expect(button.getBoundingClientRect().top).toBe(initial);
    content.scrollTop = 0;
    canvasElement.dataset.playbackDspChecked = "passed";
  },
};
export const Inactive: Story = {
  ...Workspace,
  args: { blocked: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const bass = c.getByRole("slider", { name: /^Graves/ });
    expect(bass).toBeDisabled();
    await userEvent.click(c.getByRole("button", { name: "Activer le mode DSP" }));
    expect(bass).toBeEnabled();
    canvasElement.dataset.playbackDspChecked = "passed";
  },
};

export const SidebarWidth: Story = {
  ...Workspace,
  args: { blocked: false, width: 200 },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const page = canvasElement.querySelector(".playback-page")!.getBoundingClientRect();
    const controls = canvasElement.querySelector(".playback-view-actions")!;
    for (const button of controls.querySelectorAll("button")) {
      const rect = button.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(page.left);
      expect(rect.right).toBeLessThanOrEqual(page.right);
    }
    const bass = c.getByRole("slider", { name: /^Graves/ });
    fireEvent.input(bass, { target: { value: "2.5" } });
    await userEvent.click(c.getByRole("button", { name: "Réinitialiser" }));
    expect(bass).toHaveValue("0");
    await userEvent.click(c.getByText("Document JSON du profil — avancé", { exact: true }));
    const content = canvasElement.querySelector<HTMLElement>(".dsp-workspace-content")!;
    expect(content.clientHeight).toBeGreaterThan(100);
    expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth + 1);
    const file = c.getByLabelText("Importer un profil JSON");
    expect(file.getBoundingClientRect().right).toBeLessThanOrEqual(
      content.getBoundingClientRect().right,
    );
    canvasElement.dataset.sidebarDspChecked = "passed";
  },
};

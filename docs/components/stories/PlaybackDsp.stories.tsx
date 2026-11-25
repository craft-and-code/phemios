import { DeviceVolumeView } from "../../../src/components/DeviceVolumeView";
import "../../../src/components/OutputProfiles.css";
import { ActionButton } from "../../../src/components/ActionButton";
import "../../../src/components/PlaybackCoverDetails.css";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, fireEvent, userEvent, within, waitFor } from "storybook/test";
import { PlaybackDspView } from "../../../src/components/PlaybackDspView";
import { PlaybackDspBasics } from "../../../src/components/PlaybackDspBasics";
import { PlaybackVisualControls } from "../../../src/components/PlaybackVisualControls";
import { ReceiverButton, ReceiverDialog } from "../../../src/components/ReceiverDialog";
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
      [deviceLevel, setDeviceLevel] = createSignal(0.4),
      [expanded, setExpanded] = createSignal(false);
    const labels = createEqualizerLabels();
    const profileOwner = {};
    const [receiver, setReceiver] = createSignal<"Chromecast" | "AirPlay">();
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
                receivers={
                  <>
                    <ReceiverButton
                      receiver="Chromecast"
                      onOpen={() => setReceiver("Chromecast")}
                    />
                    <ReceiverButton receiver="AirPlay" onOpen={() => setReceiver("AirPlay")} />
                    <Show when={receiver()}>
                      {(name) => (
                        <ReceiverDialog title={name()} onClose={() => setReceiver(undefined)}>
                          {name()}
                        </ReceiverDialog>
                      )}
                    </Show>
                  </>
                }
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
                    unavailable={
                      enabled()
                        ? ""
                        : "Le DSP est désactivé pour cette sortie. Activez le mode DSP pour appliquer ces réglages."
                    }
                    canActivate={!enabled()}
                    onActivate={() => setEnabled(true)}
                    basics={
                      <>
                        <PlaybackDspBasics
                          value={settings()}
                          crossfade={crossfade()}
                          disabled={!enabled()}
                          onChange={setSettings}
                          onCrossfade={setCrossfade}
                        />
                        <DeviceVolumeView
                          snapshot={{
                            device: "coreaudio:fixture",
                            level: { scalar: deviceLevel(), decibels: null },
                          }}
                          error=""
                          disabled={false}
                          onChange={setDeviceLevel}
                        />
                      </>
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
                        embedded
                        scope={settings()}
                        scopeOwner={profileOwner}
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
                        scope={settings()}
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
    const deviceLevel = c.getByRole("slider", { name: /Niveau du périphérique/ });
    expect(
      within(deviceLevel.closest("section")!).getByRole("heading", { name: "Réglages rapides" }),
    ).toBeVisible();
    fireEvent.input(deviceLevel, { target: { value: "41" } });
    expect(deviceLevel).toHaveValue("41");
    const reference = c.getByRole("slider", { name: "Aigus" });
    const levelLabel = deviceLevel.closest("fieldset")!.querySelector("label")!;
    const referenceLabel = reference.closest("label")!;
    const levelRow = levelLabel.querySelector("span") ?? levelLabel;
    const referenceRow = referenceLabel.querySelector("span")!;
    const levelGap =
      deviceLevel.getBoundingClientRect().top - levelRow.getBoundingClientRect().bottom;
    const referenceGap =
      reference.getBoundingClientRect().top - referenceRow.getBoundingClientRect().bottom;
    expect(Math.abs(levelGap - referenceGap)).toBeLessThan(1);
    expect(getComputedStyle(levelLabel.querySelector("output")!).color).toBe(
      getComputedStyle(referenceLabel.querySelector("output")!).color,
    );
    const bass = c.getByRole("slider", { name: /^Graves/ });
    fireEvent.input(bass, { target: { value: "2.5" } });
    expect(c.getByText("2.5 dB")).toBeVisible();
    fireEvent.dblClick(bass);
    expect(bass).toHaveValue("0");
    const treble = c.getByRole("slider", { name: "Aigus" });
    const preamp = c.getByRole("slider", { name: "Préamplification" });
    fireEvent.input(treble, { target: { value: "3" } });
    fireEvent.input(preamp, { target: { value: "-4" } });
    expect(treble).toHaveValue("3");
    expect(preamp).toHaveValue("-4");
    const normalization = c.getByRole("combobox", { name: "Normalisation" });
    await userEvent.click(normalization);
    await userEvent.click(
      within(canvasElement.ownerDocument.body).getByRole("option", { name: "Par piste" }),
    );
    expect(normalization).toHaveTextContent("Par piste");
    await userEvent.click(c.getByRole("button", { name: "Réinitialiser" }));
    expect(bass).toHaveValue("0");
    expect(treble).toHaveValue("0");
    expect(preamp).toHaveValue("0");
    expect(normalization).toHaveTextContent("Par album");
    expect(workspace.scrollWidth).toBeLessThanOrEqual(workspace.clientWidth + 1);
    expect(Math.abs(button.getBoundingClientRect().left - position.left)).toBeLessThan(1);
    const reset = c.getByRole("button", { name: "Réinitialiser" }),
      expand = c.getByRole("button", { name: "Afficher la vue Lecture en plein écran" });
    const rb = reset.getBoundingClientRect(),
      eb = expand.getBoundingClientRect();
    expect(Math.abs(rb.top + rb.height / 2 - eb.top - eb.height / 2)).toBeLessThan(1);
    expect(deviceLevel).toHaveValue("41");
    expect(c.queryByText("Mode DSP sélectionné")).toBeNull();
    const content = workspace.querySelector(".dsp-workspace-content")!;
    expect(content.scrollHeight).toBeGreaterThan(content.clientHeight);
    const heading = c.getByRole("heading", { name: "Réglages DSP", level: 1 });
    expect(heading.querySelector("svg")).toBeNull();
    const card = content.querySelector(".dsp-workspace-card")!.getBoundingClientRect();
    const bounds = content.getBoundingClientRect();
    expect(bounds.right - card.right).toBeGreaterThanOrEqual(12);
    expect(Math.abs(bounds.right - workspace.getBoundingClientRect().right)).toBeLessThan(1);
    const equalization = c.getByRole("heading", { name: "Égalisation et traitements avancés" });
    const presets = c.getByRole("heading", { name: "Préréglages et profils" });
    const curve = c.getByRole("group", { name: "Courbe de réponse" });
    const mode = c.getByRole("combobox", { name: "Mode" });
    expect(equalization.getBoundingClientRect().top).toBeLessThan(
      presets.getBoundingClientRect().top,
    );
    expect(mode.getBoundingClientRect().bottom).toBeLessThan(curve.getBoundingClientRect().top);
    expect(curve.getBoundingClientRect().bottom).toBeLessThan(
      within(content.querySelector<HTMLElement>(".equalizer-editor")!)
        .getByRole("button", { name: "Charger le profil courant" })
        .getBoundingClientRect().top,
    );
    c.getByText("Casque, protection et enchaînements").click();
    const limiter = c.getByRole("checkbox", { name: "Protection true peak et marge préventive" });
    const ceiling = c.getByRole("slider", { name: "Plafond" });
    expect(limiter).toBeEnabled();
    if (!limiter.matches(":checked")) await userEvent.click(limiter);
    expect(ceiling).toBeEnabled();
    fireEvent.change(ceiling, { target: { value: "-2.5" } });
    expect(ceiling).toHaveValue("-2.5");
    const crossfeed = c.getByRole("slider", { name: "Crossfeed casque" });
    fireEvent.change(crossfeed, { target: { value: "0.3" } });
    expect(c.getByText("30 %")).toBeVisible();
    const crossfade = c.getByRole("slider", { name: "Fondu entre les morceaux" });
    fireEvent.input(crossfade, { target: { value: "3500" } });
    expect(c.getByText("3.5 s")).toBeVisible();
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
    expect(c.getByRole("slider", { name: /Niveau du périphérique/ })).toBeEnabled();
    await userEvent.click(c.getByRole("button", { name: "Activer le mode DSP" }));
    expect(bass).toBeEnabled();
    canvasElement.dataset.playbackDspChecked = "passed";
  },
};

export const EqualizerScroll: Story = {
  ...Workspace,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const content = canvasElement.querySelector<HTMLElement>(".dsp-workspace-content")!;
    const editor = content.querySelector<HTMLElement>(".equalizer-editor")!;
    const plot = await c.findByRole("group", { name: "Courbe de réponse" });
    const heading = c.getByRole("heading", { name: "Égalisation et traitements avancés" });
    heading.scrollIntoView({ block: "start" });
    const start = content.scrollTop;
    // The dedicated workspace heading must not collapse the whole editor.
    (editor.querySelector<HTMLElement>(":scope > summary") ?? heading).click();
    expect(start).toBeGreaterThan(0);
    expect(plot).toBeVisible();
    expect(Math.abs(content.scrollTop - start)).toBeLessThan(1);

    const gain = c.getByRole("spinbutton", { name: "Bande 8 Gain" });
    c.getByText("Document JSON du profil — avancé").click();
    const json = c.getByRole("textbox", { name: "Document JSON du profil — avancé" });
    gain.scrollIntoView({ block: "center", inline: "nearest" });
    const before = content.scrollTop;
    const bass = c.getByRole("slider", { name: /^Graves/ });
    fireEvent.input(bass, { target: { value: "2.5" } });
    expect(plot).toBeVisible();
    expect(content.querySelector(".equalizer-curve svg")).toBe(plot);
    expect(Math.abs(content.scrollTop - before)).toBeLessThan(1);
    await waitFor(() => expect(gain).toBeEnabled());
    expect(c.getByRole("spinbutton", { name: "Bande 8 Gain" })).toBe(gain);
    expect(c.getByRole("textbox", { name: "Document JSON du profil — avancé" })).toBe(json);
    expect(Math.abs(content.scrollTop - before)).toBeLessThan(1);
    canvasElement.dataset.equalizerScrollChecked = "passed";
  },
};

export const SidebarWidth: Story = {
  ...Workspace,
  args: { blocked: false, width: 200 },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const page = canvasElement.querySelector(".playback-page")!.getBoundingClientRect();
    const controls = canvasElement.querySelector(".playback-top-controls")!;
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
    expect(content.getBoundingClientRect().top).toBeGreaterThanOrEqual(
      controls.getBoundingClientRect().bottom,
    );
    expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth + 1);
    const file = c.getByLabelText("Importer un profil JSON");
    expect(file.getBoundingClientRect().right).toBeLessThanOrEqual(
      content.getBoundingClientRect().right,
    );
    canvasElement.dataset.sidebarDspChecked = "passed";
  },
};

export const ReceiverRow: Story = {
  ...Workspace,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const dsp = canvas.getByRole("button", { name: "Réglages DSP" });
    const cast = canvas.getByRole("button", { name: "Chromecast" });
    const air = canvas.getByRole("button", { name: "AirPlay" });
    const stage = canvasElement.querySelector<HTMLElement>(".playback-stage")!;
    const rail = canvasElement.querySelector<HTMLElement>(".scene-controls")!;
    const coords = (node: Element) => node.getBoundingClientRect();
    const fullscreen = () => canvas.getByRole("button", { name: /plein écran/ });
    function checkAlignment() {
      const full = coords(fullscreen());
      const bounds = coords(stage);
      for (const button of [cast, air]) {
        const rect = coords(button);
        expect(rail.contains(button)).toBe(false);
        expect(Math.abs(rect.top + rect.height / 2 - full.top - full.height / 2)).toBeLessThan(1);
        expect(rect.height).toBe(coords(dsp).height);
        expect(rect.width).toBe(coords(dsp).width);
        expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
        expect(rect.right).toBeLessThan(full.left);
        expect(rect.bottom).toBeLessThan(coords(rail).top);
      }
      expect(coords(cast).right).toBeLessThan(coords(air).left);
      expect(full.right).toBeLessThanOrEqual(bounds.right);
    }
    checkAlignment();
    for (const button of [cast, air]) {
      await userEvent.click(button);
      const dialog = within(document.body).getByRole("dialog", {
        name: button.getAttribute("aria-label")!,
      });
      await userEvent.click(within(dialog).getByRole("button", { name: "Fermer" }));
      expect(dialog.isConnected).toBe(false);
    }
    await userEvent.click(fullscreen());
    checkAlignment();
    await userEvent.click(fullscreen());
    const main = stage.closest("main")!;
    const height = main.style.height;
    try {
      main.style.height = "230px";
      expect(rail.scrollHeight).toBeGreaterThan(rail.clientHeight);
      const wheel = new WheelEvent("wheel", { deltaY: 160, bubbles: true, cancelable: true });
      fireEvent(dsp, wheel);
      expect(wheel.defaultPrevented).toBe(false);
      air.focus();
      expect(air).toHaveFocus();
      checkAlignment();
    } finally {
      main.style.height = height;
      rail.scrollTop = 0;
      air.blur();
    }
    canvasElement.dataset.receiverRowChecked = "passed";
  },
};

export const PreampClipping: Story = {
  render: () => {
    const [count, setCount] = createSignal(7);
    return (
      <section class="dsp-workspace-card">
        <PlaybackDspBasics
          value={defaultDspSettings}
          crossfade={0}
          disabled={false}
          guardedSamples={count()}
          onChange={() => {}}
          onCrossfade={() => {}}
        />
        <button type="button" onClick={() => setCount(count() + 1)}>
          Simuler un écrêtage
        </button>
        <button type="button" onClick={() => setCount(0)}>
          Réinitialiser le compteur
        </button>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const preamp = c.getByRole("slider", { name: "Préamplification" });
    const emit = c.getByRole("button", { name: "Simuler un écrêtage" });
    expect(preamp).not.toHaveAttribute("aria-describedby");
    const before = preamp.getBoundingClientRect();
    await userEvent.click(emit);
    const notice = c.getByText("Écrêtage détecté. Baissez le préampli.");
    expect(notice).toHaveAttribute("role", "status");
    expect(preamp).toHaveAttribute("aria-describedby", notice.id);
    expect(Math.abs(preamp.getBoundingClientRect().top - before.top)).toBeLessThan(1);
    expect(Math.abs(notice.getBoundingClientRect().left - before.left)).toBeLessThan(1);
    expect(notice.getBoundingClientRect().top).toBeGreaterThanOrEqual(before.bottom);
    await userEvent.click(c.getByRole("button", { name: "Réinitialiser le compteur" }));
    expect(notice).toBeEmptyDOMElement();
    await userEvent.click(emit);
    await waitFor(() => expect(preamp).not.toHaveAttribute("aria-describedby"), { timeout: 5500 });
    expect(notice).toBeEmptyDOMElement();
  },
};

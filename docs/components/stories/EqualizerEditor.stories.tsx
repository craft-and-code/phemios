import "../../../src/components/PlaybackDsp.css";
import liveFixture from "../fixtures/equalizer-live.json";
import { PlaybackDspBasics } from "../../../src/components/PlaybackDspBasics";
import type { DspSettings } from "../../../src/library/audio-preferences";
import {
  createAlbumEqualizerLabels,
  createEqualizerLabels,
} from "../../../src/components/equalizer-labels";
import { t } from "../../../src/i18n";
import bandActions from "../fixtures/equalizer-band-actions.json";
import aggregate from "../fixtures/equalizer-aggregate.json";
import widthFixture from "../fixtures/equalizer-width.json";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createMemo, createSignal } from "solid-js";
import { expect, fireEvent, userEvent, within, waitFor } from "storybook/test";
import { EqualizerEditor } from "../../../packages/ui/EqualizerEditor";
import settingsStyles from "../../../src/styles/settings.css?raw";
import fixtures from "../fixtures/equalizer-views.json";
import point from "../fixtures/equalizer-point.json";
/** Real SDK responses, not a second implementation of filters in the explorer. */
async function inspect(text: string, rate: number) {
  const controls = JSON.parse(text).equalizer ?? fixtures[0]!.view.equalizer;
  const fixture = fixtures.find(
    (item) => JSON.stringify(item.view.equalizer) === JSON.stringify(controls),
  );
  if (rate !== 48000 || !fixture)
    throw Error("This isolated story supports only the recorded Aède configurations at 48 kHz.");
  return JSON.stringify(fixture.view);
}
const meta = {
  title: "Settings/Equalization",
  component: EqualizerEditor,
  args: {
    scope: "explorer",
    disabled: false,
    read: async () => JSON.stringify(fixtures[0]!.document),
    inspect,
    commit: () => {},
  },
  parameters: {
    docs: {
      description: {
        component:
          "One shared editor: parametric and graphic modes, retained independent channels and real Aède coefficient-response fixtures. Recorded configurations only; native inspection is required for arbitrary edits.",
      },
    },
  },
} satisfies Meta<typeof EqualizerEditor>;
export default meta;
type Story = StoryObj<typeof meta>;
export const EightBands: Story = {};
export const RetainedBands: Story = {
  args: { read: async () => JSON.stringify(fixtures[3]!.document) },
  render: (args) => {
    const [retained, setRetained] = createSignal(-4);
    return (
      <>
        <EqualizerEditor
          {...args}
          inspect={async (text, rate) => {
            const response = await inspect(text, rate);
            setRetained(JSON.parse(text).equalizer.bands[15]?.gain_db);
            return response;
          }}
        />
        <output>Retained band 16: {retained()} dB</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Equalization"));
    const count = await canvas.findByRole("spinbutton", { name: "Bands" });
    await userEvent.clear(count);
    await userEvent.type(count, "8");
    await userEvent.tab();
    await waitFor(() =>
      expect(canvas.queryByRole("spinbutton", { name: "Band 16 Gain" })).not.toBeInTheDocument(),
    );
    await expect(canvas.getByText("Retained band 16: -4 dB")).toBeVisible();
    await userEvent.clear(count);
    await userEvent.type(count, "16");
    await userEvent.tab();
    await expect(await canvas.findByRole("spinbutton", { name: "Band 16 Gain" })).toHaveValue(-4);
  },
};
export const Graphic31: Story = {
  args: {
    initiallyOpen: true,
    live: true,
    read: async () => {
      const profile = structuredClone(fixtures[4]!.document);
      profile.equalizer!.enabled = false;
      return JSON.stringify(profile);
    },
    inspect: async (text) => {
      // Replay the fixed-band layout, projecting only the controls returned by the story host.
      const equalizer = JSON.parse(text).equalizer;
      const view = structuredClone(fixtures[4]!.view);
      for (const channel of view.response.channels) {
        channel.bands.forEach((band, index) => {
          band.gain_db = equalizer.graphic.third[index];
        });
      }
      return JSON.stringify({ ...view, equalizer, rebase_edits: true });
    },
  },
  render: (args) => {
    const [applied, setApplied] = createSignal<number[]>([]);
    return (
      <>
        <EqualizerEditor
          {...args}
          commit={(text) => {
            const eq = JSON.parse(text).equalizer;
            expect(eq.enabled).toBe(true);
            setApplied((gains) => [...gains, eq.graphic.third[17]]);
          }}
        />
        <span data-graphic-applied={applied().join(",")} aria-hidden="true" />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const curve = await c.findByRole("radio", { name: "Curve" });
    const slidersOption = c.getByRole("radio", { name: "Sliders" });
    expect(curve).toBeChecked();
    expect(canvasElement.querySelector(".equalizer-curve")).not.toBeNull();
    await userEvent.click(slidersOption);
    expect(slidersOption).toBeChecked();
    const gain = await c.findByRole("slider", { name: "1000 Hz Gain" });
    expect(c.getAllByRole("slider")).toHaveLength(31);
    expect(canvasElement.querySelector(".equalizer-curve")).toBeNull();
    expect(c.queryByRole("button", { name: "Rotary controls" })).toBeNull();
    const sliders = canvasElement.querySelector<HTMLElement>(".equalizer-graphic")!;
    expect(sliders.scrollWidth).toBeGreaterThan(sliders.clientWidth);
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    expect(gain).toHaveAttribute("aria-orientation", "vertical");
    expect(c.getByRole("checkbox", { name: /^Enabled$/ })).not.toBeChecked();
    for (const value of ["4", "5", "7"]) fireEvent.input(gain, { target: { value } });
    fireEvent.click(curve);
    fireEvent.click(slidersOption);
    expect(c.getByRole("slider", { name: "1000 Hz Gain" })).toBe(gain);
    expect(gain).toHaveAttribute("aria-valuetext", "7 dB");
    expect(c.getByRole("spinbutton", { name: "1000 Hz dB" })).toHaveValue(7);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-graphic-applied="4,7"]')).not.toBeNull(),
    );
    expect(c.getByRole("checkbox", { name: /^Enabled$/ })).toBeChecked();
    await userEvent.click(curve);
    expect(c.getByRole("button", { name: /1000 Hz, 7 dB/ })).toBeInTheDocument();
    expect(c.queryByRole("slider", { name: "1000 Hz Gain" })).toBeNull();
    await userEvent.click(slidersOption);
    expect(c.getByRole("spinbutton", { name: "1000 Hz dB" })).toHaveValue(7);
    const band = c.getByRole("slider", { name: "1000 Hz Gain" });
    fireEvent.dblClick(band);
    expect(band).toHaveValue("0");
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-graphic-applied="4,7,0"]')).not.toBeNull(),
    );
    await userEvent.click(curve);
    expect(c.getByRole("button", { name: /1000 Hz, 0 dB/ })).toBeInTheDocument();
    canvasElement.dataset.graphicEqChecked = "passed";
  },
};
export const Disabled: Story = { args: { disabled: true } };

export const ImmediatelyAvailable: Story = {
  args: {
    initiallyOpen: true,
    operate: async () => {
      throw Error("This read-only story does not apply DSP or access the network.");
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await expect(await c.findByRole("spinbutton", { name: "Bands" })).toBeVisible();
    await expect(c.getByText("Search AutoEq profiles", { exact: true })).toBeVisible();
    await expect(c.getByText("Import AutoEq parametric text", { exact: true })).toBeVisible();
    await expect(c.getByRole("combobox", { name: "Display rate" })).toHaveProperty(
      "tagName",
      "BUTTON",
    );
  },
};

export const StableContextKeepsDraft: Story = {
  render: (args) => {
    const [telemetry, setTelemetry] = createSignal(0),
      [reads, setReads] = createSignal(0);
    const values = createMemo(() => ({
      scope: "same-owner",
      disabled: false,
      telemetry: telemetry(),
    }));
    return (
      <>
        <EqualizerEditor
          {...args}
          initiallyOpen
          scope={values().scope}
          disabled={values().disabled}
          read={async () => {
            setReads(reads() + 1);
            return JSON.stringify(fixtures[3]!.document);
          }}
        />
        <button onClick={() => setTelemetry(telemetry() + 1)}>Update telemetry</button>
        <output aria-label="Profile reads">{reads()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      count = await c.findByRole("spinbutton", { name: "Bands" });
    await waitFor(() => expect(count).toBeEnabled());
    await userEvent.clear(count);
    await userEvent.type(count, "8");
    await userEvent.tab();
    await expect(await c.findByText("Unapplied changes")).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Update telemetry" }));
    await expect(c.getByRole("status", { name: "Profile reads" })).toHaveTextContent("1");
    await expect(c.getByRole("spinbutton", { name: "Bands" })).toHaveValue(8);
    await expect(c.getByText("Unapplied changes")).toBeVisible();
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const SettingsGeometry: Story = {
  args: { initiallyOpen: true },
  render: (args) => (
    <div class="settings-page">
      <section class="settings-card">
        <EqualizerEditor {...args} />
      </section>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const rate = await c.findByRole("combobox", { name: "Display rate" });
    await c.findByRole("spinbutton", { name: "Bands" });
    const chart = c.getByRole("group", { name: "Frequency response" });
    const graph = chart.getBoundingClientRect();
    expect(graph.height).toBeGreaterThan(120);
    expect(Math.abs(graph.width / graph.height - 800 / 220)).toBeLessThan(0.05);
    for (const name of ["Load current profile", "Apply to playback"]) {
      const button = c.getByRole("button", { name }).getBoundingClientRect();
      expect(Math.abs(button.bottom - rate.getBoundingClientRect().bottom)).toBeLessThanOrEqual(1);
    }
    for (const name of ["Enabled", "Linked channels"]) {
      const input = c.getByRole("checkbox", { name });
      const indicator = input.getBoundingClientRect();
      const caption = input.parentElement!.querySelector("span")!.getBoundingClientRect();
      expect(caption.left).toBeGreaterThanOrEqual(indicator.right);
      expect(
        Math.abs((indicator.top + indicator.bottom - caption.top - caption.bottom) / 2),
      ).toBeLessThanOrEqual(1);
    }
    canvasElement.dataset.uiChecked = "passed";
  },
};

/** Golden native edit reply: the browser only forwards pointer/key intent. */
export const InteractiveCurve: Story = {
  args: {
    initiallyOpen: true,
    read: async () => JSON.stringify(point.document),
    inspect: async () => JSON.stringify(point.view),
    operate: async (_text, request) => {
      expect(JSON.parse(request)).toEqual(point.request);
      return JSON.stringify(point.reply);
    },
  },
  render: (args) => (
    <div class="settings-page">
      <section class="settings-card">
        <EqualizerEditor {...args} />
      </section>
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const handle = await c.findByRole("button", { name: /^Band 6: 1000 Hz, 3 dB/ });
    await waitFor(() => expect(handle).toHaveAttribute("aria-disabled", "false"));
    const line = canvasElement.querySelector<SVGPolylineElement>(".equalizer-control-line")!;
    const before = line.getAttribute("points");
    const response = canvasElement.querySelector(".equalizer-left-curve")!;
    const responseBefore = response.getAttribute("points");
    expect(before).toBeTruthy();
    handle.focus();
    await userEvent.keyboard("{ArrowUp}");
    await expect(await c.findByRole("spinbutton", { name: "Band 6 Gain" })).toHaveValue(
      point.reply.profile.equalizer.bands[5]!.gain_db,
    );
    await expect(c.getByText("Unapplied changes")).toBeVisible();
    await expect(c.getByRole("button", { name: "Apply to playback" })).toBeEnabled();
    await waitFor(() => expect(line.getAttribute("points")).not.toBe(before));
    expect(response.getAttribute("points")).not.toBe(responseBefore);
    expect(line.getAttribute("points")).toBe(response.getAttribute("points"));
    expect(canvasElement.querySelector(".equalizer-dust")).toBeNull();
    canvasElement.dataset.uiChecked = "passed";
  },
};

/** Load the actual host reset last, as in the App entry point. */
export const SettingsStylesLoadedLast: Story = {
  ...SettingsGeometry,
  render: (args) => (
    <div class="settings-page">
      <section class="settings-card">
        <EqualizerEditor {...args} />
      </section>
      <style>{settingsStyles}</style>
    </div>
  ),
};

/** Recorded native reply for the equivalent +0.5 dB pointer position; no filter math in JS. */
export const PointerCurve: Story = {
  args: { ...InteractiveCurve.args },
  render: (args) => {
    const [request, setRequest] = createSignal("");
    return (
      <>
        <EqualizerEditor
          {...args}
          operate={async (_text, operation) => {
            const value = JSON.parse(operation);
            expect(value.action).toBe("equalizer_point");
            expect(value.channel).toBe(0);
            expect(value.band).toBe(5);
            expect(value.position.y).toBeCloseTo(point.reply.view.handles[0]![5]!.y, 5);
            setRequest(operation);
            return JSON.stringify(point.reply);
          }}
        />
        <output aria-label="Pointer request">{request()}</output>
      </>
    );
  },
};

export const StableFilterColumns: Story = {
  args: { ...InteractiveCurve.args },
  render: (args) => {
    const [long, setLong] = createSignal(false);
    return (
      <>
        <button onClick={() => setLong(true)}>Long filter caption</button>
        <EqualizerEditor
          {...args}
          label={(key) =>
            key === "bell" ? (long() ? "VeryLongTranslatedBellFilterName".repeat(3) : "Bell") : key
          }
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const combo = await c.findByRole("combobox", { name: "Band 1 Filter" });
    const columns = () =>
      [...canvasElement.querySelectorAll(".equalizer-parametric th")].map((cell) => {
        const rect = cell.getBoundingClientRect();
        return [rect.left, rect.width];
      });
    const before = columns();
    await userEvent.click(c.getByRole("button", { name: "Long filter caption" }));
    columns().forEach((rect, i) =>
      rect.forEach((value, j) => expect(Math.abs(value - before[i]![j]!)).toBeLessThan(1)),
    );
    combo.scrollIntoView({ block: "center", inline: "nearest" });
    const y = window.scrollY,
      top = combo.getBoundingClientRect().top;
    await userEvent.click(combo);
    await userEvent.keyboard("{End}");
    expect(window.scrollY).toBe(y);
    expect(Math.abs(combo.getBoundingClientRect().top - top)).toBeLessThan(1);
    await userEvent.keyboard("{Escape}");
    canvasElement.dataset.filtersChecked = "passed";
  },
};
export const WidthCurve: Story = {
  args: {
    initiallyOpen: true,
    read: async () => JSON.stringify(widthFixture.document),
    inspect: async () => JSON.stringify(widthFixture.view),
  },
  render: (args) => {
    const [request, setRequest] = createSignal("");
    return (
      <>
        <EqualizerEditor
          {...args}
          operate={async (_text, operation) => {
            const request = JSON.parse(operation);
            const expected = widthFixture.cases.find(
              (item) => item.request.position.q_right === request.position?.q_right,
            )!;
            expect(request.action).toBe("equalizer_point");
            expect(request.band).toBe(5);
            expect(request.position.q_x).toBeCloseTo(expected.request.position.q_x, 5);
            setRequest(operation);
            return JSON.stringify(expected.reply);
          }}
        />
        <output aria-label="Width request">{request()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const handle = await within(canvasElement).findByRole("button", {
      name: /^Q width right: Band 6:/,
    });
    expect(getComputedStyle(handle).touchAction).toBe("none");
    canvasElement.dataset.widthReady = "passed";
  },
};

export const AggregateCurve: Story = {
  args: {
    initiallyOpen: true,
    read: async () => JSON.stringify(aggregate.document),
    inspect: async (text) =>
      JSON.stringify(
        JSON.parse(text).equalizer.bands[0].gain_db === 3.1 ? aggregate.knob.view : aggregate.view,
      ),
    operate: async (_text, operation) => {
      const request = JSON.parse(operation);
      const recorded = request.action === "equalizer_add" ? aggregate.add : aggregate.point;
      for (const [key, value] of Object.entries(recorded.request)) {
        if (typeof value === "number")
          expect(request[key]).toBeCloseTo(value, key === "x" || key === "y" ? 2 : 8);
        else expect(request[key]).toEqual(value);
      }
      return JSON.stringify(recorded.reply);
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const handle = await c.findByRole("button", { name: /^Band 1: 1000 Hz, 3 dB/ });
    const line = canvasElement.querySelector(".equalizer-control-line")!;
    const before = line.getAttribute("points");
    handle.focus();
    await userEvent.keyboard("{ArrowUp}");
    await waitFor(() => expect(line.getAttribute("points")).not.toBe(before));
    expect(canvasElement.querySelector(".equalizer-dust")).toBeNull();
    canvasElement.dataset.aggregateChecked = "passed";
  },
};
export const RotaryBands: Story = {
  args: { ...AggregateCurve.args },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("spinbutton", { name: "Bands" });
    await userEvent.click(c.getByRole("button", { name: "Rotary controls" }));
    const gain = c.getByRole("slider", { name: "Band 1 Gain" });
    gain.focus();
    fireEvent.input(gain, { target: { value: "3.1" } });
    await waitFor(() => expect(gain).toHaveValue("3.1"));
    expect(c.getByText("3.1 dB")).toBeVisible();
    canvasElement.dataset.rotaryChecked = "passed";
  },
};

export const AddCurveBand: Story = {
  args: { ...AggregateCurve.args },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("button", { name: "Add band" }));
    await waitFor(() => expect(c.getByRole("spinbutton", { name: "Bands" })).toHaveValue(2));
    canvasElement.dataset.addChecked = "passed";
  },
};

export const DoubleClickCurve: Story = {
  args: { ...AggregateCurve.args },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("button", { name: "Add band" });
    const svg = canvasElement.querySelector<SVGSVGElement>(".equalizer-plot svg")!;
    const p = new DOMPoint(400, 110).matrixTransform(svg.getScreenCTM()!);
    fireEvent.doubleClick(svg, { clientX: p.x, clientY: p.y });
    await waitFor(() => expect(c.getByRole("spinbutton", { name: "Bands" })).toHaveValue(2));
    canvasElement.dataset.doubleClickChecked = "passed";
  },
};

export const SixBandsAndActions: Story = {
  args: {
    initiallyOpen: true,
    read: async () => JSON.stringify(bandActions.document),
    inspect: async () => JSON.stringify(bandActions.view),
    operate: async (_document, operation) => {
      const request = JSON.parse(operation);
      const action =
        request.action === "equalizer_remove"
          ? bandActions.remove
          : request.action === "equalizer_reset"
            ? bandActions.reset
            : bandActions.add;
      expect(request).toEqual(action.request);
      return JSON.stringify(action.reply);
    },
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const count = await c.findByRole("spinbutton", { name: "Bands" });
    expect(count).toHaveValue(6);
    await userEvent.click(c.getByRole("button", { name: "Remove band 1" }));
    await waitFor(() => expect(count).toHaveValue(5));
    await userEvent.click(c.getByRole("button", { name: "Reset equalizer" }));
    await waitFor(() => expect(count).toHaveValue(6));
    await userEvent.click(c.getByRole("button", { name: "Add band" }));
    await waitFor(() => expect(count).toHaveValue(7));
    canvasElement.dataset.bandActionsChecked = "passed";
  },
};

export const AlbumTiming: Story = {
  args: { initiallyOpen: true, albumOnly: true },
  render: (args) => <EqualizerEditor {...args} label={createAlbumEqualizerLabels()} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const text = t(
      "La correction s’ajoute au profil d’écoute en mode DSP, pour les prochaines pistes préparées. Les marges de protection restent prioritaires.",
    );
    expect(await c.findByText(text)).toBeVisible();
    expect(
      c.queryByText(
        t(
          "Les filtres compatibles, les graves, les aigus et le préampli changent avec une courte transition. La normalisation, la protection et la sortie nécessitent une réouverture de lecture.",
        ),
      ),
    ).toBeNull();
    expect(c.getByRole("button", { name: t("Enregistrer pour cet album") })).toBeDisabled();
    canvasElement.dataset.albumTimingChecked = "passed";
  },
};

export const EffectTiming: Story = {
  args: {
    initiallyOpen: true,
    operate: async (text, request) => {
      expect(JSON.parse(request)).toMatchObject({
        action: "render_patch",
        settings: { buffer_ms: 250 },
      });
      const profile = JSON.parse(text);
      const view = structuredClone(fixtures[0]!.view);
      // Exercise a retained host whose recorded SDK still advertises 250 ms.
      view.effects!.render.buffer_ms = 250;
      profile.render = view.effects!.render;
      return JSON.stringify({ version: 1, profile, view });
    },
  },
  render: (args) => <EqualizerEditor {...args} label={createEqualizerLabels()} />,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const section = await c.findByText(t("Crossfeed, convolution et protection"));
    await userEvent.click(section);
    expect(
      await c.findByText(
        t(
          "Ces réglages restent un brouillon jusqu’à l’application. Les filtres compatibles changent alors avec une courte transition ; la normalisation, la protection et la sortie nécessitent un arrêt puis une relance de la lecture.",
        ),
      ),
    ).toBeVisible();
    await userEvent.click(c.getByText(t("Lecture et normalisation"), { selector: "summary" }));
    const shortest = c.getByRole("button", { name: t("Utiliser le tampon minimal") });
    await userEvent.click(shortest);
    const reserve = c.getByRole("spinbutton", { name: t("Tampon de lecture (ms)") });
    await waitFor(() => expect(reserve).toHaveValue(250));
    expect(shortest).toBeDisabled();
    expect(c.getByRole("button", { name: t("Appliquer à la lecture") })).toBeEnabled();
    canvasElement.dataset.effectTimingChecked = "passed";
  },
};

export const LiveApplication: Story = {
  render: () => {
    const [value, setValue] = createSignal(liveFixture.reply.settings as DspSettings);
    const [applied, setApplied] = createSignal(0);
    return (
      <>
        <PlaybackDspBasics
          value={value()}
          crossfade={0}
          disabled={false}
          onChange={setValue}
          onCrossfade={() => {}}
        />
        <span data-live-applications={applied()} aria-hidden="true" />
        <EqualizerEditor
          scope="live-owner"
          initiallyOpen
          live
          read={async () => JSON.stringify(liveFixture.base)}
          inspect={async (text) =>
            JSON.stringify(
              JSON.parse(text).equalizer.bands[1].gain_db === 3
                ? liveFixture.reply.view
                : liveFixture.initial_view,
            )
          }
          commit={async (draft, baseline) => {
            expect(JSON.parse(baseline!)).toEqual(liveFixture.base);
            expect(JSON.parse(draft)).toEqual(liveFixture.draft);
            setValue(liveFixture.reply.settings as DspSettings);
            setApplied((n) => n + 1);
          }}
          label={createEqualizerLabels()}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const gain = await c.findByRole("spinbutton", { name: "Bande 2 Gain" });
    const svg = canvasElement.querySelector(".equalizer-curve svg");
    fireEvent.change(gain, { target: { value: "3" } });
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-live-applications="1"]')).not.toBeNull(),
    );
    expect(c.getByRole("slider", { name: "Aigus" })).toHaveValue("-2");
    expect(canvasElement.querySelector(".equalizer-curve svg")).toBe(svg);
    expect(c.getByRole("button", { name: "Appliquer à la lecture" })).toBeDisabled();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.liveEqChecked = "passed";
  },
};

export const LegacyManualApplication: Story = {
  render: () => {
    const [applied, setApplied] = createSignal(0);
    return (
      <>
        <span data-manual-applications={applied()} aria-hidden="true" />
        <EqualizerEditor
          scope="legacy-owner"
          initiallyOpen
          live
          read={async () => JSON.stringify(liveFixture.current)}
          inspect={async (text) => {
            const result = structuredClone(
              JSON.parse(text).equalizer.bands[1].gain_db === 3
                ? liveFixture.reply.view
                : liveFixture.initial_view,
            );
            delete (result as { rebase_edits?: boolean }).rebase_edits;
            return JSON.stringify(result);
          }}
          commit={async (text, baseline) => {
            expect(baseline).toBeUndefined();
            expect(JSON.parse(text)).toEqual(liveFixture.reply.profile);
            setApplied((n) => n + 1);
          }}
          label={createEqualizerLabels()}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const gain = await c.findByRole("spinbutton", { name: "Bande 2 Gain" });
    fireEvent.change(gain, { target: { value: "3" } });
    const apply = c.getByRole("button", { name: "Appliquer à la lecture" });
    await waitFor(() => expect(apply).toBeEnabled());
    expect(canvasElement.querySelector('[data-manual-applications="0"]')).not.toBeNull();
    expect(
      c.getByText(
        "L’EQ en direct nécessite une version native à jour. Appliquer reste disponible.",
      ),
    ).toBeVisible();
    await userEvent.click(apply);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-manual-applications="1"]')).not.toBeNull(),
    );
    canvasElement.dataset.legacyEqChecked = "passed";
  },
};

/** A rejected live write must not turn later manual EQ into a silent pending draft. */
export const LiveRetry: Story = {
  render: () => {
    const [attempts, setAttempts] = createSignal(0);
    return (
      <>
        <span data-live-attempts={attempts()} aria-hidden="true" />
        <EqualizerEditor
          scope="retry-owner"
          initiallyOpen
          live
          read={async () => JSON.stringify(liveFixture.current)}
          inspect={async (text) =>
            JSON.stringify(
              JSON.parse(text).equalizer.bands[1].gain_db === 3
                ? liveFixture.reply.view
                : liveFixture.initial_view,
            )
          }
          commit={async () => {
            const attempt = attempts() + 1;
            setAttempts(attempt);
            if (attempt === 1) throw Error("Temporary native refusal");
          }}
          label={createEqualizerLabels()}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const gain = await c.findByRole("spinbutton", { name: "Bande 2 Gain" });
    fireEvent.change(gain, { target: { value: "3" } });
    await c.findByText(/Temporary native refusal/);
    fireEvent.change(gain, { target: { value: "0" } });
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-live-attempts="2"]')).not.toBeNull(),
    );
    await waitFor(() =>
      expect(c.getByRole("button", { name: "Appliquer à la lecture" })).toBeDisabled(),
    );
    fireEvent.change(gain, { target: { value: "3" } });
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-live-attempts="3"]')).not.toBeNull(),
    );
    await waitFor(() =>
      expect(c.getByRole("button", { name: "Appliquer à la lecture" })).toBeDisabled(),
    );
    expect(c.queryByText(/Temporary native refusal/)).not.toBeInTheDocument();
    expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth + 1);
    canvasElement.dataset.liveRetryChecked = "passed";
  },
};

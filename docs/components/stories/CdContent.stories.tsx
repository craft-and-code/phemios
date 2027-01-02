import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal, Show, type ComponentProps } from "solid-js";
import { createCdIdentification } from "../../../src/cd/identification";
import { OpticalMaintenance } from "../../../src/components/OpticalMaintenance";
import { CdHeader } from "../../../src/components/CdHeader";
import type { OpticalMode } from "../../../src/dvd/model";
import { DvdHeader } from "../../../src/components/DvdHeader";
import { DvdContent } from "../../../src/components/DvdContent";
import { cdPlaybackAction, cdPlaying } from "../../../src/cd/model";
import { CdContent } from "../../../src/components/CdContent";
import { t } from "../../../src/i18n";
const disc = {
  token: "0000000000000002",
  tracks: [1, 2, 3].map((number) => ({
    reference: `track:cd/0000000000000002/${number}`,
    number,
    duration_ms: number * 60000,
  })),
};
const drive = { id: "0000000000000001", name: "Example CD drive", error: null, disc };
/** Same pure header/body composition as the native page, without drive or audio IO. */
function CdScenario(props: ComponentProps<typeof CdContent>) {
  const selected = () => props.drives.find((item) => item.id === props.selected);
  return (
    <section class="page result-page cd-page" style={{ "min-height": "640px" }}>
      <CdHeader
        drive={selected()}
        native={props.native}
        opening={false}
        ejecting={props.ejecting}
        pending={props.busy}
        loading={props.busy}
        reading={["playing", "paused", "connecting"].includes(props.playbackStatus ?? "idle")}
        discPlaying={cdPlaying(
          selected()?.disc?.token,
          props.playing,
          props.playbackStatus ?? "idle",
        )}
        transportBusy={props.transportBusy}
        onOpen={() => {}}
        onEject={() => {}}
        onRefresh={() => {}}
        onCancel={() => {}}
      />
      <CdContent {...props} />
    </section>
  );
}
const meta = {
  title: "Sources/CdContent",
  component: CdContent,
  args: {
    drives: [drive],
    selected: drive.id,
    busy: false,
    error: "",
    native: true,
    playing: "",
    playbackStatus: "idle",
    canPlay: true,
    transportBusy: false,
    ejecting: false,
    onSelect: () => {},
    onPlay: () => {},
  },
  render: (args) => <CdScenario {...args} />,
} satisfies Meta<typeof CdContent>;
export default meta;
type Story = StoryObj<typeof meta>;
export const AudioDisc: Story = {
  play: ({ canvasElement }) => {
    const header = canvasElement.querySelector(".page-sticky-header .cd-header-actions");
    expect(header).not.toBeNull();
    const rows = canvasElement.querySelectorAll(".cd-tracks > li");
    expect(getComputedStyle(rows[0]!).borderBottomStyle).toBe("solid");
    expect(getComputedStyle(rows[rows.length - 1]!).borderBottomStyle).toBe("none");
    const buttons = within(header as HTMLElement).getAllByRole("button");
    expect(
      buttons.map((button) => button.getAttribute("aria-label") || button.textContent?.trim()),
    ).toEqual([t("Ouvrir une image CUE"), t("Éjecter le CD"), t("Actualiser")]);
  },
};
export const NoDrive: Story = {
  args: { drives: [] },
  play: ({ canvasElement }) => {
    expect(within(canvasElement).getByRole("button", { name: t("Éjecter le CD") })).toBeDisabled();
  },
};
export const NarrowControls: Story = {
  render: (args) => (
    <div style={{ "max-inline-size": "200px" }}>
      <CdScenario {...args} />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const page = canvasElement.querySelector<HTMLElement>(".cd-page")!;
    const header = page.querySelector(".page-sticky-header")!;
    const bounds = header.getBoundingClientRect();
    const controls = within(header as HTMLElement).getAllByRole("button");
    expect(controls).toHaveLength(3);
    for (const control of controls) {
      const rect = control.getBoundingClientRect();
      expect(rect.left).toBeGreaterThanOrEqual(bounds.left);
      expect(rect.right).toBeLessThanOrEqual(bounds.right + 1);
      expect(rect.height).toBeGreaterThanOrEqual(24);
    }
    expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);
    canvasElement.dataset.cdControlsChecked = "passed";
  },
};
export const Detecting: Story = { args: { busy: true } };
export const BrowserPreview: Story = { args: { drives: [], native: false } };
export const TrackSelection: Story = {
  render: (args) => {
    const [playing, setPlaying] = createSignal("");
    const [status, setStatus] = createSignal("idle");
    return (
      <CdScenario
        {...args}
        playing={playing()}
        playbackStatus={status()}
        onPlay={(index) => {
          const target = disc.tracks[index ?? 0]!.reference;
          const action = cdPlaybackAction(
            disc.token,
            playing(),
            status(),
            index === undefined ? undefined : target,
          );
          if (action === "pause") setStatus("paused");
          else {
            if (action === "play") setPlaying(target);
            setStatus("playing");
          }
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const actions = canvasElement.querySelector(".cd-actions")!;
    expect(actions.querySelector("button:last-child")).toHaveAttribute("data-play-reference");
    expect(canvasElement.querySelector(".cd-disc-art svg")).toBeNull();
    expect(canvas.getByRole("button", { name: t("Éjecter le CD") })).toBeEnabled();
    const playControls = canvasElement.querySelectorAll<HTMLButtonElement>(
      ".cd-actions .play-action, .cd-tracks .play-action",
    );
    expect(playControls).toHaveLength(disc.tracks.length + 1);
    for (const button of playControls) {
      const control = button.getBoundingClientRect();
      const triangle = button.querySelector("path")!.getBoundingClientRect();
      expect(
        Math.abs((triangle.left + triangle.right - control.left - control.right) / 2),
      ).toBeLessThan(0.75);
      expect(
        Math.abs((triangle.top + triangle.bottom - control.top - control.bottom) / 2),
      ).toBeLessThan(0.75);
    }
    await userEvent.click(canvas.getByRole("button", { name: t("Lire la piste {0}", 2) }));
    expect(
      canvas.getByRole("button", {
        name: t("Arrêtez la lecture du CD pour actualiser les lecteurs."),
      }),
    ).toBeDisabled();
    expect(canvas.getByRole("button", { name: t("Éjecter le CD") })).toBeDisabled();
    expect(canvas.getByRole("button", { name: t("Mettre le CD en pause") })).toBeEnabled();
    expect(
      canvas.getByRole("button", { name: t("Mettre la piste {0} en pause", 2) }),
    ).toBeEnabled();
    expect(canvasElement.querySelector(".cd-tracks > li.current")?.textContent).toContain(
      t("Piste {0}", 2),
    );
    await userEvent.click(canvas.getByRole("button", { name: t("Mettre le CD en pause") }));
    expect(canvas.getByRole("button", { name: t("Reprendre le CD") })).toBeEnabled();
    expect(canvas.getByRole("button", { name: t("Reprendre la piste {0}", 2) })).toBeEnabled();
    expect(canvas.getByRole("button", { name: t("Éjecter le CD") })).toBeEnabled();
    await userEvent.click(canvas.getByRole("button", { name: t("Reprendre la piste {0}", 2) }));
    expect(canvas.getByRole("button", { name: t("Mettre le CD en pause") })).toBeEnabled();
    expect(canvasElement.querySelector(".cd-tracks > li.current")?.textContent).toContain(
      t("Piste {0}", 2),
    );
    await userEvent.click(canvas.getByRole("button", { name: t("Lire la piste {0}", 3) }));
    expect(
      canvas.getByRole("button", { name: t("Mettre la piste {0} en pause", 3) }),
    ).toBeEnabled();
    expect(canvas.getByRole("button", { name: t("Lire la piste {0}", 2) })).toBeEnabled();
  },
};

export const EmptyDrive: Story = {
  args: { drives: [{ ...drive, disc: null }] },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("button", { name: t("Éjecter le CD") })).toBeEnabled();
    expect(canvas.getByRole("button", { name: t("Actualiser") })).toBeEnabled();
    expect(canvas.queryByRole("button", { name: t("Lire le CD") })).toBeNull();
  },
};

export const CueImage: Story = {
  args: {
    drives: [
      {
        ...drive,
        image: true,
        name: "Example.cue",
        disc: {
          ...disc,
          title: "Example suite",
          artist: "Fictional Ensemble",
          tracks: disc.tracks.map((track, index) => ({
            ...track,
            title: ["Overture", "Nocturne", "Finale"][index] ?? null,
          })),
        },
      },
    ],
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("heading", { name: "Example suite" })).toBeVisible();
    expect(canvas.getByText("Nocturne")).toBeVisible();
    expect(canvas.getByRole("button", { name: t("Fermer l’image CD") })).toBeEnabled();
  },
};

export const AnotherDiscIsPlaying: Story = {
  args: { playing: "track:cd/0000000000000009/1", playbackStatus: "playing" },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("button", { name: t("Lire le CD") })).toBeEnabled();
    expect(canvas.queryByRole("button", { name: t("Mettre le CD en pause") })).toBeNull();
    expect(canvas.getByRole("button", { name: t("Éjecter le CD") })).toBeEnabled();
  },
};
export const BufferingDisc: Story = {
  args: { playing: disc.tracks[1]!.reference, playbackStatus: "connecting" },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("button", { name: t("Mettre le CD en pause") })).toBeEnabled();
    expect(canvas.getByRole("button", { name: t("Éjecter le CD") })).toBeDisabled();
  },
};

/** Runs the actual optional-name admission model, with a synthetic response and no network/drive. */
export const AutomaticTrackNames: Story = {
  render: (args) => {
    const identification = createCdIdentification(
      () => [drive],
      async (token) => {
        await new Promise((resolve) => setTimeout(resolve, 250));
        return {
          token,
          metadata: {
            status: "matched",
            title: "Night Signals",
            artist: "Synthetic Ensemble",
            tracks: ["Opening", "Interlude", "Finale"].map((title) => ({
              title,
              artist: "Synthetic Ensemble",
            })),
          },
        };
      },
    );
    return (
      <CdScenario
        {...args}
        drives={identification.drives()}
        identification={identification.message(disc.token)}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.findByRole("heading", { name: "Night Signals" })).resolves.toBeVisible();
    expect(canvas.getByText("Interlude")).toBeVisible();
    expect(canvas.getByRole("status")).toHaveTextContent(t("Titres complétés avec MusicBrainz."));
    expect(canvas.getByRole("button", { name: t("Lire le CD") })).toBeEnabled();
  },
};

export const OpticalModes: Story = {
  render: (args) => {
    const [mode, setMode] = createSignal<OpticalMode>("cd");
    return (
      <section class="page result-page cd-page" style={{ "min-height": "640px" }}>
        <Show
          when={mode() !== "cd"}
          fallback={
            <>
              <CdHeader
                drive={undefined}
                native
                opening={false}
                ejecting={false}
                pending={false}
                loading={false}
                reading={false}
                discPlaying={false}
                transportBusy={false}
                onMode={setMode}
                onOpen={() => {}}
                onEject={() => {}}
                onRefresh={() => {}}
                onCancel={() => {}}
              />
              <CdContent {...args} drives={[]} selected="" />
            </>
          }
        >
          <DvdHeader
            mode={mode() === "bluray" ? "bluray" : "dvd"}
            native
            onEject={() => {}}
            onRefresh={() => {}}
            onCancelRefresh={() => {}}
            busy={false}
            onOpen={() => {}}
            onMode={setMode}
          />
          <DvdContent media={undefined} busy={false} error="" onCommand={() => {}} />
        </Show>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      page = canvasElement.querySelector<HTMLElement>(".cd-page")!;
    const mode = () => c.getByRole("radio", { checked: true });
    expect(c.queryByText(t("Lecteur CD"), { exact: true })).toBeNull();
    const type = getComputedStyle(mode());
    const style = { size: type.fontSize, weight: type.fontWeight };
    const toggleBounds = c.getByRole("radiogroup").getBoundingClientRect();
    expect(
      Math.abs(
        toggleBounds.left - page.querySelector(".page-heading")!.getBoundingClientRect().left,
      ),
    ).toBeLessThan(1);
    const label = c.getByRole("radio", { name: "Blu-ray" });
    const text = document.createRange();
    text.selectNodeContents(label);
    const word = text.getBoundingClientRect(),
      slot = label.getBoundingClientRect();
    expect(word.left - slot.left).toBeGreaterThanOrEqual(8);
    expect(slot.right - word.right).toBeGreaterThanOrEqual(8);
    const cdRefresh = c.getByRole("button", { name: t("Actualiser") }).getBoundingClientRect();
    const cdEject = c.getByRole("button", { name: t("Éjecter le CD") }).getBoundingClientRect();
    const cdIcon = page.querySelector(".empty-state svg")!.outerHTML;
    const cdEmpty = page.querySelector<HTMLElement>(".empty-state")!.getBoundingClientRect();
    const cdGap = cdEmpty.top - page.querySelector("header")!.getBoundingClientRect().bottom;
    const bottomGap = page.getBoundingClientRect().bottom - cdEmpty.bottom;
    expect(mode()).toHaveTextContent(/^CD$/);
    mode().focus();
    await userEvent.keyboard("{ArrowRight}");
    expect(mode()).toHaveTextContent(/^DVD$/);
    expect(mode()).toHaveFocus();
    const dvdStyle = getComputedStyle(mode());
    expect({ size: dvdStyle.fontSize, weight: dvdStyle.fontWeight }).toEqual(style);
    expect(c.queryByRole("button", { name: t("CD audio") })).toBeNull();
    expect(c.getByRole("button", { name: t("Lire un DVD") })).toBeEnabled();
    const empty = page.querySelector<HTMLElement>(".empty-state")!;
    expect(empty.querySelector("svg")!.outerHTML).toBe(cdIcon);
    const dvdRefresh = c.getByRole("button", { name: t("Actualiser") }).getBoundingClientRect();
    const dvdEject = c.getByRole("button", { name: t("Éjecter le DVD") }).getBoundingClientRect();
    expect(Math.abs(dvdRefresh.right - cdRefresh.right)).toBeLessThan(1);
    expect(Math.abs(dvdEject.right - cdEject.right)).toBeLessThan(1);
    expect(dvdEject.right).toBeLessThan(dvdRefresh.left);
    const dvdEmpty = empty.getBoundingClientRect();
    expect(
      Math.abs(dvdEmpty.top - page.querySelector("header")!.getBoundingClientRect().bottom - cdGap),
    ).toBeLessThan(1);
    expect(
      Math.abs(page.getBoundingClientRect().bottom - dvdEmpty.bottom - bottomGap),
    ).toBeLessThan(1);
    const icon = empty.querySelector("svg")!.getBoundingClientRect();
    expect(Math.abs((icon.left + icon.right - dvdEmpty.left - dvdEmpty.right) / 2)).toBeLessThan(1);
    await userEvent.keyboard("{ArrowRight}");
    expect(mode()).toHaveTextContent(/^Blu-ray$/);
    expect(mode()).toHaveFocus();
    expect(c.getByRole("button", { name: t("Ouvrir un dossier Blu-ray") })).toBeEnabled();
    expect(c.queryByRole("button", { name: t("Lire un DVD") })).toBeNull();
    // The switch keeps its place while the views change around it.
    const moved = c.getByRole("radiogroup").getBoundingClientRect();
    expect([moved.left, moved.top, moved.width]).toEqual([
      toggleBounds.left,
      toggleBounds.top,
      toggleBounds.width,
    ]);
    expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);
    await userEvent.keyboard("{ArrowRight}");
    expect(mode()).toHaveTextContent(/^CD$/);
    expect(mode()).toHaveFocus();
    canvasElement.dataset.opticalModesChecked = "passed";
  },
};
export const OpticalModesNarrow: Story = {
  ...OpticalModes,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const MaintenanceAppearance: Story = {
  render: () => {
    const [image, setImage] = createSignal(false);
    return (
      <>
        <button onClick={() => setImage(!image())}>Image</button>
        <OpticalMaintenance
          native
          available
          busy={false}
          reading={false}
          playing={false}
          ejecting={false}
          refreshing={false}
          image={image()}
          ejectLabel={image() ? t("Fermer l’image CD") : t("Éjecter le CD")}
          onEject={() => {}}
          onRefresh={() => {}}
          onCancel={() => {}}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const check = () => {
      const eject = canvasElement.querySelector<HTMLElement>(".cd-header-maintenance button")!;
      const refresh = canvas.getByRole("button", { name: t("Actualiser") });
      const a = getComputedStyle(eject),
        b = getComputedStyle(refresh);
      expect(a.backgroundColor).toBe("rgba(0, 0, 0, 0)");
      expect(b.backgroundColor).toBe(a.backgroundColor);
      // A real pointer can remain over either action across hot reloads.
      // Compare resting borders only when both controls are actually at rest.
      if (!eject.matches(":hover, :focus-visible") && !refresh.matches(":hover, :focus-visible"))
        expect(a.borderColor).toBe(b.borderColor);
      expect(eject.getBoundingClientRect().height).toBe(refresh.getBoundingClientRect().height);
    };
    check();
    await userEvent.click(canvas.getByRole("button", { name: /^Image$/ }));
    expect(canvas.getByRole("button", { name: t("Fermer l’image CD") })).toBeEnabled();
    check();
    canvasElement.dataset.maintenanceAppearanceChecked = "passed";
  },
};

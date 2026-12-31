import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { createSignal, Show } from "solid-js";
import { AnalysisReport } from "../../../src/analysis-report/AnalysisReport";
import { AnalysisDocument } from "../../../src/analysis-report/AnalysisDocument";
import { AnalysisImportView } from "../../../src/components/AnalysisImportView";
import { locale, t } from "../../../src/i18n";
import { parseAnalysisDocument } from "../../../src/analysis-report/model";
import { reportFile, albumReport } from "./analysis-report-fixtures";
const meta = {
  title: "Data/AnalysisReport",
  component: AnalysisReport,
  args: { analysis: { source: "flaccompagnon", stale: false, source_data: reportFile() } },
  parameters: {
    docs: {
      description: {
        component:
          "Reusable guided report: identical imported/retained rendering, explicit validity, optional details and literal provider text. Fictional measurements only.",
      },
    },
  },
} satisfies Meta<typeof AnalysisReport>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Guided: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText("MD5 audio FLAC conforme")).toBeVisible();
    const shield = canvasElement.querySelector(".far-shield svg")!;
    expect(shield.getBoundingClientRect().width).toBe(18);
    expect(
      canvasElement.querySelector(".far-integrity")!.getBoundingClientRect().height,
    ).toBeLessThan(180);
    expect(canvasElement.querySelectorAll(".far-expansion").length).toBe(1);
    expect(canvas.getByRole("button", { name: "Tout déplier" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await userEvent.click(canvas.getByRole("button", { name: "Tout déplier" }));
    expect(canvas.getByRole("button", { name: "Tout replier" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(canvas.getByText("Profondeur de bits")).toBeDefined();
    const summary = canvasElement.querySelector(".far-detection summary")!;
    expect(canvas.getByText("No finding in performed checks.")).toBeVisible();
    const glyph = summary.querySelector("svg")!.getBoundingClientRect(),
      bounds = summary.getBoundingClientRect();
    expect(Math.abs(glyph.y + glyph.height / 2 - bounds.y - bounds.height / 2)).toBeLessThan(1);
    await userEvent.click(canvas.getByRole("button", { name: "Tout replier" }));
    expect(canvasElement.querySelectorAll("details[open]").length).toBe(0);
  },
};
export const ImportedAlbum: Story = {
  render: () => <AnalysisDocument files={parseAnalysisDocument(albumReport())} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(
      canvasElement.querySelector('.far-files-heading [aria-label="Intégrité audio"] svg'),
    ).not.toBeNull();
    expect(canvasElement.querySelector(".far-files button .far-good")).not.toBeNull();
    expect(
      canvas.getByText(
        "Conforme dans le rapport ; le fichier actuel n’a pas été vérifié par Phémios.",
      ),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: /02 - Éclats/ }));
    expect(canvas.getByText("Transcoded")).toBeVisible();
    expect(canvas.getByText("MD5 audio FLAC différent")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Tout déplier" }));
    expect(canvas.getByText("Extension incohérente")).toBeVisible();
  },
};
export const ImportSelection: Story = {
  render: () => {
    const [files, setFiles] = createSignal<unknown[]>(),
      [document, setDocument] = createSignal(""),
      [error, setError] = createSignal("");
    return (
      <>
        <div class="analysis-page-actions">
          <AnalysisImportView
            select={async () => albumReport()}
            label="Voir une analyse FlacCompagnon"
            onImport={setFiles}
            onError={setError}
          />
          <AnalysisImportView
            select={async () => albumReport()}
            label="Importer une analyse de FlacCompagnon"
            onDocument={setDocument}
            onError={setError}
          />
        </div>
        <output data-testid="imported-document" hidden>
          {document()}
        </output>
        <Show when={error()}>
          <p role="alert">{error()}</p>
        </Show>
        <Show when={files()}>{(value) => <AnalysisDocument files={value()} />}</Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const view = canvas.getByRole("button", { name: "Voir une analyse FlacCompagnon" });
    expect(view.querySelector("svg")).toHaveClass("lucide-eye");
    const save = canvas.getByRole("button", { name: "Importer une analyse de FlacCompagnon" });
    expect(save.querySelector("svg")).toHaveClass("lucide-download");
    for (const button of [view, save]) {
      const icon = button.querySelector("svg")!;
      expect(icon).toHaveAttribute("aria-hidden", "true");
      const glyph = icon.getBoundingClientRect(),
        frame = button.getBoundingClientRect();
      expect(glyph.width).toBe(18);
      expect(glyph.left).toBeGreaterThanOrEqual(frame.left);
      expect(glyph.right).toBeLessThanOrEqual(frame.right);
      expect(Math.abs(glyph.y + glyph.height / 2 - frame.y - frame.height / 2)).toBeLessThan(1);
    }
    await userEvent.click(save);
    expect(canvas.getByTestId("imported-document").textContent).toBe(albumReport());
    await userEvent.click(view);
    expect(await canvas.findByText("2 pistes dans le rapport")).toBeVisible();
    expect(canvas.queryByRole("alert")).toBeNull();
    canvasElement.dataset.importActionsChecked = "passed";
  },
};
export const LiteralDiagnostics: Story = {
  args: {
    analysis: {
      source: "flaccompagnon",
      stale: false,
      source_data: {
        ...reportFile("<img src=x onerror=alert(1)>.flac"),
        error: "<script>alert('not executable')</script>",
        flac_md5: { state: "Error", detail: "Unexpected EOF" },
      },
    },
  },
  play: async ({ canvasElement }) => {
    expect(canvasElement.querySelector("img,script")).toBeNull();
    expect(
      within(canvasElement).getByText("<script>alert('not executable')</script>"),
    ).toBeVisible();
  },
};

export const MarkerHints: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      marker = canvas.getByRole("button", { name: /Niveau intégré :/ });
    await userEvent.hover(marker);
    expect(canvas.getByRole("tooltip")).toHaveTextContent("LUFS");
    await userEvent.unhover(marker);
    expect(canvas.queryByRole("tooltip")).toBeNull();
    await userEvent.click(marker);
    await userEvent.unhover(marker);
    expect(canvas.getByRole("tooltip")).toBeVisible();
    await userEvent.click(marker);
    expect(canvas.queryByRole("tooltip")).toBeNull();
    await userEvent.click(marker);
    await userEvent.keyboard("{Escape}");
    expect(canvas.queryByRole("tooltip")).toBeNull();
  },
};
export const RememberedDisclosures: Story = {
  render: () => {
    const [sections, setSections] = createSignal<
        import("../../../src/analysis-report/disclosure").AnalysisSection[]
      >([]),
      [mounted, setMounted] = createSignal(true);
    return (
      <>
        <button onClick={() => setMounted(!mounted())}>Mount report</button>
        <Show when={mounted()}>
          <AnalysisReport
            analysis={{ source: "flaccompagnon", stale: false, source_data: reportFile() }}
            sections={sections()}
            onSectionsChange={setSections}
          />
        </Show>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Le fichier et le signal"));
    expect(await canvas.findByText("Profondeur de bits")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Mount report" }));
    await userEvent.click(canvas.getByRole("button", { name: "Mount report" }));
    expect(canvas.getByText("Profondeur de bits")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Tout replier" }));
    expect(canvasElement.querySelectorAll("details[open]").length).toBe(0);
  },
};

export const RejectedExpansion: Story = {
  args: { sections: [], onSectionsChange: () => {} },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Le fichier et le signal"));
    expect(canvasElement.querySelectorAll("details[open]").length).toBe(0);
    await userEvent.click(canvas.getByRole("button", { name: "Tout déplier" }));
    expect(canvasElement.querySelectorAll("details[open]").length).toBe(0);
    expect(canvas.getByRole("button", { name: "Tout déplier" })).toHaveAttribute(
      "aria-expanded",
      "false",
    );
  },
};

export const EventDetails: Story = {
  args: {
    analysis: {
      source: "flaccompagnon",
      stale: false,
      source_data: { ...reportFile(), duration_secs: 187.733333333 },
    },
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const timeline = canvasElement.querySelector(".far-events svg")! as SVGSVGElement;
    const bounds = timeline.getBoundingClientRect(),
      matrix = timeline.getScreenCTM()!;
    expect(Math.abs(matrix.e - bounds.left)).toBeLessThan(3);
    expect(Math.abs(matrix.a * 600 - bounds.width)).toBeLessThan(3);
    const first = canvas.getByRole("button", { name: /Clic.*42,3/ });
    await userEvent.hover(first);
    expect(canvas.getByRole("status")).toHaveTextContent("42,3");
    await userEvent.unhover(first);
    expect(canvas.getByRole("status")).toBeEmptyDOMElement();
    await userEvent.click(first);
    expect(canvas.getByRole("status")).toHaveTextContent("42,3");
    expect(canvas.getByRole("status")).toHaveTextContent("Canal 1");
    expect(canvas.getByRole("status")).toHaveTextContent("0,001");
    await userEvent.keyboard("{Escape}");
    expect(canvas.getByRole("status")).not.toHaveTextContent("42,3");
  },
};

export const AggregateShield: Story = {
  render: () => {
    const [mixed, setMixed] = createSignal(false);
    return (
      <>
        <button onClick={() => setMixed(!mixed())}>Mix evidence</button>
        <AnalysisDocument
          files={[
            { source: "flaccompagnon", stale: false, source_data: reportFile() },
            {
              source: "flaccompagnon",
              stale: false,
              source_data: {
                ...reportFile("02.flac"),
                flac_md5: { state: mixed() ? "Present" : "Match" },
              },
            },
          ]}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const shield = canvas.getByRole("img", { name: "Intégrité audio" });
    expect(shield).toHaveClass("far-good");
    await userEvent.click(canvas.getByRole("button", { name: "Mix evidence" }));
    expect(shield).not.toHaveClass("far-good");
  },
};
export const MarkerDismissal: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      marker = canvas.getByRole("button", { name: /Niveau intégré :/ });
    await userEvent.click(marker);
    expect(canvas.getByRole("tooltip")).toBeVisible();
    await userEvent.click(canvas.getByRole("heading", { name: "Détection" }));
    expect(canvas.queryByRole("tooltip")).toBeNull();
    await userEvent.click(marker);
    await userEvent.tab();
    expect(marker).toHaveAttribute("aria-pressed", "false");
    expect(marker).not.toHaveAttribute("aria-describedby");
    expect(canvas.getAllByRole("tooltip")).toHaveLength(1);
    expect(canvas.getByRole("tooltip")).toHaveTextContent("Dynamique");
  },
};

export const TouchHints: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      marker = canvas.getByRole("button", { name: /Niveau intégré :/ });
    const tap = async () =>
      userEvent.pointer([{ keys: "[TouchA>]", target: marker }, { keys: "[/TouchA]" }]);
    await tap();
    expect(marker).toHaveAttribute("aria-pressed", "true");
    expect(canvas.getByRole("tooltip")).toBeVisible();
    await tap();
    expect(marker).toHaveAttribute("aria-pressed", "false");
    expect(canvas.queryByRole("tooltip")).toBeNull();
  },
};

export const CompleteImport: Story = {
  render: () => {
    const [reads, setReads] = createSignal(0);
    return (
      <>
        <AnalysisImportView
          disabled={true}
          select={async () => {
            setReads(reads() + 1);
            return albumReport();
          }}
          onDocument={() => {}}
          onError={() => {}}
        />
        <output data-testid="reads">{reads()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("button", { name: "Importer une analyse" })).toBeDisabled();
    expect(
      c.getByRole("button", { name: "Importer une analyse" }).querySelector("svg"),
    ).toHaveClass("lucide-download");
    await userEvent.click(c.getByRole("button", { name: "Importer une analyse" }));
    expect(c.getByTestId("reads")).toHaveTextContent("0");
    canvasElement.dataset.completeImportChecked = "passed";
  },
};

export const MissingAlbumFolder: Story = {
  render: () => {
    const [offline, setOffline] = createSignal(true);
    const [reads, setReads] = createSignal(0);
    return (
      <section class="album-analysis-jobs" style={{ "max-width": "320px" }}>
        <div class="section-heading">
          <h2>{t("Analyse de l’album")}</h2>
        </div>
        <section class="job-controls">
          <div class="job-actions">
            <div class="job-report-import">
              <AnalysisImportView
                label={t("Importer un rapport JSON")}
                folderUnavailable={offline()}
                select={async () => {
                  setReads(reads() + 1);
                  return null;
                }}
                onDocument={() => {}}
                onError={() => {}}
              />
            </div>
          </div>
        </section>
        <label>
          <input
            type="checkbox"
            checked={offline()}
            onChange={(e) => setOffline(e.currentTarget.checked)}
          />
          {locale() === "fr" ? "Volume déconnecté" : "Drive disconnected"}
        </label>
        <output data-testid="reads" hidden>
          {reads()}
        </output>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const button = c.getByRole("button", { name: t("Importer un rapport JSON") });
    const picker = c.getByLabelText(t("Rapport JSON FlacCompagnon"));
    const toggle = c.getByRole("checkbox");
    expect(button).toBeDisabled();
    expect(picker).toBeDisabled();
    expect(button.title).toMatch(/dossier de cet album|album’s folder/);
    expect(button).toHaveAttribute("aria-description", button.title);
    await userEvent.click(button);
    expect(c.getByTestId("reads")).toHaveTextContent("0");
    await userEvent.click(toggle);
    expect(button).toBeEnabled();
    expect(picker).toBeEnabled();
    expect(button.title).toBe("");
    await userEvent.click(button);
    expect(c.getByTestId("reads")).toHaveTextContent("1");
    await userEvent.click(toggle);
    expect(button).toBeDisabled();
    canvasElement.dataset.missingFolderChecked = "passed";
  },
};

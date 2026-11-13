import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { FileIntegrityView, DuplicateFilesView } from "../../../src/components/FileIntegrityView";
import { LibraryForgetView } from "../../../src/components/LibraryForgetView";
import { RefreshButton } from "../../../src/components/RefreshButton";
import type { IntegrityFile, IntegrityPage } from "../../../src/library/file-integrity";
import type { ForgetPreview as ForgetDocument } from "../../../src/library/library-maintenance";
import "../../../src/components/LibraryTools.css";
const file: IntegrityFile = {
  id: "1".repeat(16),
  title: "A sufficiently long fictional track title",
  path: "/music/Example Ensemble/An album with a long name/01 — Example track.flac",
  reference: null,
  current: true,
  reference_digest: { sha256: "a".repeat(64), md5: "b".repeat(32), crc32: "c".repeat(8) },
  reference_at: 1700000000,
  last: { at: 1700000000, status: "reference", pcm_status: "not_requested" },
};
const page: IntegrityPage = {
  version: 1,
  offset: 0,
  limit: 50,
  total: 2,
  library_total: 2,
  counts: { reference: 1, changed: 1 },
  items: [
    file,
    {
      ...file,
      id: "2".repeat(16),
      title: "A second track",
      current: false,
      last: { ...file.last!, status: "changed" },
    },
  ],
  last_run: {
    id: 1,
    audio: false,
    done: 2,
    total: 2,
    cancelled: false,
    started_at: 1700000000,
    finished_at: 1700000001,
  },
};
const meta = { title: "Diagnostic/FileIntegrity", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const References: Story = {
  render: () => {
    const [status, filter] = createSignal(""),
      [audio, setAudio] = createSignal(false),
      [busy, setBusy] = createSignal(false);
    return (
      <section class="page doctor-page">
        <FileIntegrityView
          page={page}
          status={status()}
          audio={audio()}
          busy={busy()}
          progress={busy() ? { done: 1, total: 2 } : undefined}
          refresh={<RefreshButton busy={false} onRefresh={() => {}} />}
          onStatus={filter}
          onAudio={setAudio}
          onStart={() => setBusy(true)}
          onCancel={() => setBusy(false)}
          onOffset={() => {}}
        />
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getAllByText("Référence initiale").length).toBeGreaterThan(0);
    await userEvent.click(c.getByRole("checkbox"));
    expect(c.getByRole("checkbox")).toBeChecked();
    await userEvent.click(c.getByRole("button", { name: "Vérifier tous les fichiers" }));
    expect(c.getByRole("progressbar")).toHaveValue(1);
    await userEvent.click(c.getByRole("button", { name: "Arrêter" }));
    expect(c.queryByRole("progressbar")).toBeNull();
    const host = canvasElement.getBoundingClientRect();
    for (const el of canvasElement.querySelectorAll("button,input,code")) {
      const r = el.getBoundingClientRect();
      expect(r.right).toBeLessThanOrEqual(host.right + 1);
      expect(r.left).toBeGreaterThanOrEqual(host.left - 1);
    }
    const actions = [
      c.getByRole("button", { name: "Créer les références manquantes" }),
      c.getByRole("button", { name: "Vérifier tous les fichiers" }),
    ].map((el) => el.getBoundingClientRect());
    expect(Math.abs(actions[0]!.height - actions[1]!.height)).toBeLessThan(1);
    canvasElement.dataset.integrityChecked = "passed";
  },
};
export const Narrow: Story = {
  ...References,
  render: () => (
    <div style={{ width: "360px", "max-width": "100%" }}>
      <FileIntegrityView
        page={page}
        status=""
        audio={false}
        busy={false}
        refresh={<RefreshButton busy={false} onRefresh={() => {}} />}
        onStatus={() => {}}
        onAudio={() => {}}
        onStart={() => {}}
        onCancel={() => {}}
        onOffset={() => {}}
      />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const host = canvasElement.firstElementChild!.getBoundingClientRect();
    for (const e of canvasElement.querySelectorAll("button,input,code")) {
      expect(e.getBoundingClientRect().right).toBeLessThanOrEqual(host.right + 1);
    }
    canvasElement.dataset.integrityChecked = "passed";
  },
};
export const Duplicates: Story = {
  render: () => (
    <DuplicateFilesView
      page={{
        version: 1,
        kind: "file",
        offset: 0,
        limit: 20,
        total: 1,
        library_total: 2,
        items: [
          {
            id: "a".repeat(16),
            kind: "file",
            total: 2,
            items: [
              file,
              { ...file, id: "2".repeat(16), path: "/music/Copy/01 — Example track.flac" },
            ],
          },
        ],
      }}
      kind="file"
      busy={false}
      refresh={<RefreshButton busy={false} onRefresh={() => {}} />}
      onKind={() => {}}
      onOffset={() => {}}
    />
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      selector = c.getByRole("combobox", { name: "Preuve de doublon" }).getBoundingClientRect(),
      refresh = c.getByRole("button", { name: "Actualiser" }).getBoundingClientRect();
    if (canvasElement.getBoundingClientRect().width > 640)
      expect(
        Math.abs(selector.y + selector.height / 2 - refresh.y - refresh.height / 2),
      ).toBeLessThan(1);
    const heading = c.getByRole("heading", { name: "2 fichiers" });
    const card = heading.parentElement!.getBoundingClientRect();
    expect(heading.getBoundingClientRect().top - card.top).toBeCloseTo(17);
    const firstRow = within(heading.parentElement!).getAllByRole("listitem")[0]!;
    expect(
      firstRow.getBoundingClientRect().top - heading.getBoundingClientRect().bottom,
    ).toBeCloseTo(8);
    canvasElement.dataset.integrityChecked = "passed";
  },
};
export const ForgetPreview: Story = {
  render: () => {
    const [preview, setPreview] = createSignal<ForgetDocument>();
    const fixture: ForgetDocument = {
      version: 1,
      revision: "a".repeat(16),
      filter: { kind: "analyses", source: "flaccompagnon", pending: true },
      offset: 0,
      limit: 50,
      total: 1,
      providers: ["flaccompagnon"],
      counts: { analysis: 1 },
      scan_required: false,
      items: [{ source: "flaccompagnon", subject: "/music/Example/01.flac", kind: "analysis" }],
    };
    return (
      <div class="library-tools">
        <LibraryForgetView
          filter={fixture.filter}
          preview={preview()}
          busy={false}
          onFilter={() => setPreview(undefined)}
          onReview={() => setPreview(fixture)}
          onForget={() => setPreview(undefined)}
          onOffset={() => {}}
        />
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("button", { name: "Oublier les données sélectionnées" })).toBeNull();
    await userEvent.click(c.getByRole("button", { name: "Examiner les données concernées" }));
    expect(c.getByText("/music/Example/01.flac")).toBeVisible();
    expect(c.getByRole("button", { name: "Oublier les données sélectionnées" })).toBeVisible();
    canvasElement.dataset.integrityChecked = "passed";
  },
};

export const Queued: Story = {
  render: () => {
    const [running, setRunning] = createSignal(true),
      [progress, setProgress] = createSignal<{ done: number; total: number }>();
    return (
      <>
        <button type="button" onClick={() => setProgress({ done: 2, total: 3 })}>
          Simuler la progression
        </button>
        <FileIntegrityView
          page={page}
          status=""
          audio={false}
          busy={running()}
          running={running()}
          progress={progress()}
          refresh={<RefreshButton busy={false} onRefresh={() => {}} />}
          onStatus={() => {}}
          onAudio={() => {}}
          onStart={() => setRunning(true)}
          onCancel={() => {
            setRunning(false);
            setProgress(undefined);
          }}
          onOffset={() => {}}
        />
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Contrôle en attente…")).toBeVisible();
    const bar = c.getByRole("progressbar", { name: "Progression du contrôle des fichiers" });
    expect(bar).not.toHaveAttribute("value");
    const result = c.getByText(page.items[0]!.title);
    await userEvent.click(c.getByRole("button", { name: "Simuler la progression" }));
    expect(c.getByRole("progressbar")).toBe(bar);
    expect(bar).toHaveAttribute("value", "2");
    expect(getComputedStyle(bar).accentColor).not.toBe("auto");
    expect(c.getByText(page.items[0]!.title)).toBe(result);
    await userEvent.click(c.getByRole("button", { name: "Arrêter" }));
    expect(c.queryByText("Contrôle en attente…")).toBeNull();
    canvasElement.dataset.integrityChecked = "passed";
  },
};
/** A file hash measured later must not make an undated acoustic fingerprint look current. */
export const Acoustic: Story = {
  render: () => (
    <DuplicateFilesView
      page={{
        version: 1,
        kind: "acoustic",
        offset: 0,
        limit: 20,
        total: 1,
        library_total: 2,
        items: [
          {
            id: "a".repeat(16),
            kind: "acoustic",
            total: 2,
            items: [
              file,
              { ...file, id: "2".repeat(16), path: "/music/Copy/01 — Example track.flac" },
            ],
          },
        ],
      }}
      kind="acoustic"
      busy={false}
      refresh={<RefreshButton busy={false} onRefresh={() => {}} />}
      onKind={() => {}}
      onOffset={() => {}}
    />
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getAllByText("Actualité de l’empreinte non vérifiée")).toHaveLength(2);
    expect(c.queryByText("Référence initiale")).toBeNull();
    expect(c.queryByText("Référence SHA-256 conservée")).toBeNull();
    const host = canvasElement.getBoundingClientRect();
    for (const el of canvasElement.querySelectorAll("button,code")) {
      expect(el.getBoundingClientRect().right).toBeLessThanOrEqual(host.right + 1);
    }
    canvasElement.dataset.acousticChecked = "passed";
  },
};

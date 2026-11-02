import { createSignal, For } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { AlbumIntegrity } from "../../../src/components/AlbumIntegrity";
import { TrackIntegrity } from "../../../src/components/TrackIntegrity";
import { createAlbumIntegrity } from "../../../src/library/album-integrity";
import type { Job } from "../../../src/library/jobs";
import type { AccountSession } from "../../../src/library/server";
const paths = ["/music/01.flac", "/music/02.flac", "/music/03.flac"];
const meta = {
  title: "Actions/AlbumIntegrityResume",
  component: AlbumIntegrity,
  args: { busy: false, enabled: true, cancellable: false, onStart: () => {}, onCancel: () => {} },
} satisfies Meta<typeof AlbumIntegrity>;
export default meta;
type Story = StoryObj<typeof meta>;
export const ContinueCancelled: Story = {
  render: () => {
    const [owner, setOwner] = createSignal<AccountSession>({
        server: "https://music.example",
        account: { id: "first", username: "first", role: "admin" },
      }),
      [jobs, setJobs] = createSignal<Job[]>([]),
      [skipped, setSkipped] = createSignal<readonly string[]>([]);
    let next = 7;
    const job = (id: number): Job => ({
      source: "server",
      task_id: id,
      kind: "check",
      release: "release:fixture",
      status: "running",
    });
    const report = (start: number) => ({
      exit_code: start ? 1 : 0,
      stderr: "",
      output_truncated: false,
      stdout: JSON.stringify({
        version: 1,
        files: paths.slice(start, start ? 3 : 1).map((path, index) => ({
          path,
          status: start ? (index ? "ko" : "no_hash") : "ok",
          verifier: "Rust",
        })),
      }),
    });
    const check = createAlbumIntegrity({
      release: () => "release:fixture",
      session: owner,
      paths: () => paths,
      jobs,
      start: async (_release, skipFiles) => {
        setSkipped(skipFiles);
        const id = next++;
        setJobs([job(id)]);
        return id;
      },
      cancel: async () => {
        setJobs((rows) => rows.map((row) => ({ ...row, status: "cancelled" })));
      },
    });
    return (
      <>
        <AlbumIntegrity
          busy={check.busy()}
          enabled={check.enabled()}
          cancellable={check.canCancel()}
          onStart={() => void check.start()}
          onCancel={() => void check.cancel()}
        />
        <ul>
          <For each={paths}>
            {(path) => (
              <li>
                {path}
                <TrackIntegrity result={check.result(path)} />
              </li>
            )}
          </For>
        </ul>
        <button onClick={() => setJobs([{ ...job(7), partial_result: report(0) }])}>
          Terminer le premier fichier
        </button>
        <button onClick={() => setJobs([{ ...job(8), status: "failed", result: report(1) }])}>
          Terminer les fichiers restants
        </button>
        <button
          onClick={() => setOwner({ ...owner(), account: { ...owner().account, id: "second" } })}
        >
          Autre compte
        </button>
        <output aria-label="Fichiers ignorés à la reprise">{JSON.stringify(skipped())}</output>
        <output aria-label="Erreur">{check.error()}</output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.queryByRole("img", { name: "Empreinte vérifiée" })).not.toBeInTheDocument();
    await userEvent.click(c.getByRole("button", { name: "Tester l’intégrité de l’album" }));
    await userEvent.click(c.getByRole("button", { name: "Terminer le premier fichier" }));
    expect(c.getByRole("img", { name: "Empreinte vérifiée" })).toBeInTheDocument();
    await userEvent.click(c.getByRole("button", { name: "Arrêter le test" }));
    await userEvent.click(c.getByRole("button", { name: "Tester l’intégrité de l’album" }));
    await waitFor(() =>
      expect(c.getByLabelText("Fichiers ignorés à la reprise")).toHaveTextContent(
        JSON.stringify(paths.slice(0, 1)),
      ),
    );
    expect(c.getByRole("img", { name: "Empreinte vérifiée" })).toBeInTheDocument();
    await userEvent.click(c.getByRole("button", { name: "Terminer les fichiers restants" }));
    expect(c.getByRole("img", { name: "Empreinte vérifiée" })).toBeInTheDocument();
    expect(c.getByRole("img", { name: "Échec du contrôle d’intégrité" })).toBeInTheDocument();
    expect(c.getByLabelText("Erreur").textContent).toBe("");
    await userEvent.click(c.getByRole("button", { name: "Autre compte" }));
    expect(c.queryByRole("img", { name: "Empreinte vérifiée" })).not.toBeInTheDocument();
    canvasElement.dataset.integrityResumeChecked = "passed";
  },
};

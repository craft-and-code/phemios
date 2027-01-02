import { requireLibraryTools } from "../library/library-tools";
import { createEffect, createMemo, createSignal, on, onCleanup, Show } from "solid-js";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  type IntegrityFile,
  integrityRoot,
  parseIntegrityPage,
  parseDuplicatePage,
  type IntegrityMode,
  type DuplicateKind,
} from "../library/file-integrity";
import { FilePath } from "../components/FilePath";
import { FileIntegrityView, DuplicateFilesView } from "../components/FileIntegrityView";
import { RefreshButton } from "../components/RefreshButton";
import { Feedback } from "../components/Feedback";
import { AccountNotice } from "../components/AccountNotice";
import { requestAede } from "../platform/desktop";
import { t } from "../i18n";
/** Per-source reporting; hashing and persisted resume belong entirely to Aède. */
export function FileIntegrity(props: { duplicates?: boolean }) {
  const library = useLibrary(),
    [offset, setOffset] = createSignal(0),
    [status, setStatus] = createSignal(""),
    [kind, setKind] = createSignal<DuplicateKind>("file"),
    [audio, setAudio] = createSignal(false),
    [pending, setPending] = createSignal(false),
    [error, setError] = createSignal("");
  let epoch = 0,
    alive = true;
  onCleanup(() => {
    alive = false;
    epoch++;
  });
  createEffect(() => {
    void library.session();
    void library.source();
    epoch++;
    setOffset(0);
    setError("");
    setPending(false);
  });
  const job = createMemo(() =>
    library.tasks
      .jobs()
      .filter((j) => j.source === library.source() && j.kind === "integrity_check")
      .at(-1),
  );
  const active = () => {
    const j = job();
    return j && ["queued", "running"].includes(j.status) ? j : undefined;
  };
  const scope = createMemo(() => {
    const owner = library.session(),
      source = library.source();
    return owner?.account.role === "admin" && library.parental.available(source)
      ? {
          owner,
          source,
          offset: offset(),
          status: status(),
          kind: kind(),
          duplicates: props.duplicates,
          policy: library.parental.viewScope(),
        }
      : false;
  });
  const read = createDiagnosticRead(
    scope,
    async (key, admission) => {
      await requireLibraryTools(key.source, key.owner, "library_integrity_v1");
      if (!admission.current()) return undefined;
      const query = {
        offset: String(key.offset),
        limit: key.duplicates ? "20" : "50",
        ...(key.duplicates ? { kind: key.kind } : key.status ? { status: key.status } : {}),
      };
      const raw = await requestAede(
        integrityRoot + (key.duplicates ? "/duplicates" : ""),
        query,
        "GET",
        null,
        key.source,
        key.owner,
      );
      return key.duplicates
        ? { duplicates: parseDuplicatePage(raw, key.source, key.kind, key.offset) }
        : { integrity: parseIntegrityPage(raw, key.source, key.offset) };
    },
    { retainOnError: true },
  );
  const settledRun = createMemo(() => {
    const row = job();
    return row && !active() ? `${row.source}:${row.task_id}:${row.status}` : undefined;
  });
  createEffect(
    on(
      settledRun,
      (run) => {
        if (run) void read.refetchAfterWrite();
      },
      { defer: true },
    ),
  );
  async function act(mode?: IntegrityMode) {
    if (pending()) return;
    const ticket = epoch;
    setPending(true);
    setError("");
    try {
      if (mode)
        await library.tasks.startIntegrity(
          library.source(),
          mode,
          mode === "resume" ? (read.current()?.integrity?.last_run?.audio ?? audio()) : audio(),
        );
      else if (active()) await library.tasks.cancel(active()!.task_id, library.source());
    } catch (failure) {
      if (alive && ticket === epoch) setError(String(failure));
    } finally {
      if (alive && ticket === epoch) setPending(false);
    }
  }
  const path = (file: IntegrityFile) => <FilePath path={file.path} reference={file.reference} />;
  const refresh = () => (
    <RefreshButton
      identity={library.session()}
      busy={read.loading()}
      pending={read.pending()}
      disabled={pending() || !!active()}
      onRefresh={read.refetch}
      onCancel={read.cancel}
    />
  );
  return (
    <>
      <AccountNotice />
      <Show when={library.session()?.account.role !== "admin"}>
        <p>{t("Droits administrateur nécessaires.")}</p>
      </Show>
      <Feedback
        error
        persistent
        message={
          error() ||
          read.error() ||
          job()?.tracking_error ||
          (job()?.error
            ? t(
                "Le contrôle a échoué. Les références ont été conservées ; actualisez le rapport et consultez le diagnostic.",
              )
            : "")
        }
      />
      <Show
        when={props.duplicates}
        fallback={
          <FileIntegrityView
            page={read.current()?.integrity}
            filePath={path}
            status={status()}
            audio={audio()}
            busy={pending() || !!active() || read.pending()}
            running={!!active()}
            progress={active()?.progress}
            refresh={refresh()}
            onStatus={(v) => {
              setOffset(0);
              setStatus(v);
            }}
            onAudio={setAudio}
            onStart={act}
            onCancel={() => act()}
            onOffset={setOffset}
          />
        }
      >
        <DuplicateFilesView
          page={read.current()?.duplicates}
          filePath={path}
          kind={kind()}
          busy={read.pending()}
          refresh={refresh()}
          onKind={(v) => {
            setOffset(0);
            setKind(v);
          }}
          onOffset={setOffset}
        />
      </Show>
    </>
  );
}

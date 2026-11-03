import "./FoldersPage.css";
import { readFolderContent, downloadFolderBlob } from "../library/folder-content";
import { createMemo, createSignal, createEffect, createResource, onCleanup, Show } from "solid-js";
import { FolderBrowser, type FolderRequest } from "../components/FolderBrowser";
import { Button } from "../../packages/ui/Button";
import { Feedback } from "../components/Feedback";
import { AccountNotice } from "../components/AccountNotice";
import { EmptyState } from "../components/EmptyState";
import { PageLoader } from "../components/PageLoader";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import {
  copyFolderLocation,
  libraryFolderProvider,
  readFolderRoots,
  type FolderRead,
} from "../library/folders";
import {
  isNative,
  getRuntimeInfo,
  libraryFolderAction,
  libraryFolderDownload,
  requestAede,
} from "../platform/desktop";
import { t } from "../i18n";
/** Authenticated live folders reuse the shared browser and Aède's existing playback queue. */
export function FoldersPage() {
  const library = useLibrary();
  const [runtime] = createResource(getRuntimeInfo);
  const [message, setMessage] = createSignal(""),
    [failure, setFailure] = createSignal(false),
    [downloading, setDownloading] = createSignal(false);
  let disposed = false;
  onCleanup(() => {
    disposed = true;
  });
  const scope = createMemo(
    () => {
      const session = library.session(),
        source = library.source(),
        policy = library.parental.viewScope();
      const scannedAt = library.trackSources().find((s) => s.source === source)?.scannedAt;
      return session ? { session, source, policy, scannedAt } : undefined;
    },
    undefined,
    {
      equals: (a, b) =>
        a?.session === b?.session &&
        a?.source === b?.source &&
        a?.policy === b?.policy &&
        a?.scannedAt === b?.scannedAt,
    },
  );
  createEffect(() => {
    scope();
    setMessage("");
    setDownloading(false);
  });
  const reads = createDiagnosticRead(
    () => scope() ?? false,
    async (held, admission) => {
      const current = () => !disposed && scope() === held && admission.current();
      const read: FolderRead = (path, query = {}, method = "GET", body = null) => {
        if (disposed || scope() !== held)
          return Promise.reject(Error(t("Navigation annulée : le contexte a changé.")));
        return requestAede(path, query, method, body, held.source, held.session);
      };
      return {
        held,
        roots: await readFolderRoots(read, current),
        provider: libraryFolderProvider(read, () => !disposed && scope() === held),
      };
    },
  );
  const data = () => reads.current();
  const actions = createMemo<FolderRequest["action"][]>(() => {
    const held = scope();
    if (!held) return [];
    return [
      "copy-location",
      ...(!downloading() &&
      (!isNative() || runtime()?.capabilities?.includes("library_folder_download"))
        ? ["download" as const]
        : []),
      ...(library.player.canStart(`track:@phemios/${held.source}/queue`)
        ? (["play", "append"] as const)
        : []),
      ...(held.source === "local" &&
      held.session.account.role !== "auditor" &&
      isNative() &&
      runtime()?.capabilities?.includes("library_folder_actions")
        ? (["open", "reveal"] as const)
        : []),
    ];
  });
  async function perform(request: FolderRequest) {
    const held = scope();
    if (!held || data()?.held !== held || (request.action === "download" && downloading())) return;
    const current = () => !disposed && scope() === held;
    const read: FolderRead = (path, query = {}, method = "GET", body = null) => {
      if (disposed || scope() !== held)
        return Promise.reject(Error(t("Navigation annulée : le contexte a changé.")));
      return requestAede(path, query, method, body, held.source, held.session);
    };
    setMessage("");
    setFailure(false);
    try {
      if (request.action === "play" || request.action === "append") {
        const load = async (admitted: () => boolean) => {
          if (!current() || !admitted()) return;
          const result = await read("/api/me/v1/folders/playback", {}, "POST", {
            ids: request.entries.map((e) => e.id),
          });
          return current() && admitted() ? result : undefined;
        };
        if (request.action === "play") await library.player.readSelection(load, held.source);
        else await library.player.appendSelection(load, held.source);
      } else if (request.action === "download") {
        const entry = request.entries[0];
        if (!entry || request.entries.length !== 1 || entry.kind === "directory" || downloading())
          return;
        setDownloading(true);
        setMessage(t("Téléchargement en cours…"));
        if (isNative()) {
          await libraryFolderDownload(entry.id, held.source, held.session);
        } else {
          const file = await readFolderContent(
            read,
            entry.id,
            new AbortController().signal,
            current,
            64 * 1024 * 1024,
          );
          if (current()) downloadFolderBlob(file.bytes, file.name);
        }
        if (current())
          setMessage(t(isNative() ? "Fichier téléchargé." : "Téléchargement demandé."));
      } else if (request.action === "copy-location") {
        await copyFolderLocation(
          (async () => {
            const v = (await read("/api/me/v1/folders", {
              id: request.location.id,
              resolve: "true",
            })) as { path?: unknown };
            if (!current()) throw Error(t("Navigation annulée : le contexte a changé."));
            if (typeof v.path !== "string" || v.path.length > 4096)
              throw Error(t("Emplacement de dossier invalide."));
            return v.path;
          })(),
        );
        if (current()) setMessage(t("Chemin copié."));
      } else {
        const entry = request.entries[0];
        if (!entry || request.entries.length !== 1) throw Error(t("Sélectionnez un seul fichier."));
        await libraryFolderAction(entry.id, request.action, held.source, held.session);
      }
    } catch (error) {
      if (current()) {
        setFailure(true);
        setMessage(t(error instanceof Error ? error.message : String(error)));
      }
    } finally {
      if (current() && request.action === "download") setDownloading(false);
    }
  }
  return (
    <section class="folders-page" aria-label={t("Dossiers")}>
      <AccountNotice />
      <Feedback error={failure()} message={message()} onClose={() => setMessage("")} />
      <Show when={reads.error()}>
        <Feedback error persistent message={reads.error()} />
        <Button onClick={() => void reads.refetch()}>{t("Réessayer")}</Button>
      </Show>
      <Show when={reads.loading()}>
        <PageLoader />
      </Show>
      <Show when={data()?.roots.length ? data() : undefined}>
        {(value) => (
          <FolderBrowser
            roots={value().roots}
            provider={value().provider}
            scope={value().held}
            actions={actions()}
            onAction={(r) => void perform(r)}
          />
        )}
      </Show>
      <Show when={scope() && !reads.loading() && !reads.error() && data()?.roots.length === 0}>
        <EmptyState icon="folder">{t("Aucun dossier dans cette bibliothèque.")}</EmptyState>
      </Show>
      <Show when={scope()?.source === "server"}>
        <p class="notice">
          {t(
            "Les dossiers sont ceux du serveur. Les actions système locales ne sont pas disponibles.",
          )}
        </p>
      </Show>
    </section>
  );
}

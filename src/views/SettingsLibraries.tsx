import { createAccountConnection } from "../components/account-connection";
import { ArtistPublicationChoice } from "../components/ArtistPublicationChoice";
import { ArtistAlbumOrderChoice } from "../components/ArtistAlbumOrderChoice";
import { ChoiceSelect } from "../components/ChoiceSelect";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { ExcludedFolders } from "../components/ExcludedFolders";
import { Icon } from "../components/Icon";
import { ActionButton } from "../components/ActionButton";
import { createDemandCatalogue } from "../library/demand-catalogue";
import { referenceSource } from "../library/sources";
import { ImageCacheSettings } from "../components/ImageCacheSettings";
import { ServerCacheSettings } from "../components/ServerCacheSettings";
import { CoverSizeSettings } from "../components/CoverSizeSettings";
import { menuLabel, type MenuPreferences } from "../navigation/menu-preferences";
import { ServerRoots } from "../components/ServerRoots";
import { Feedback } from "../components/Feedback";
import { artistSlideshowSeconds, createToolPreferences } from "../library/tool-preferences";
import { locale, t } from "../i18n";
import { createSignal, For, Show } from "solid-js";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { useLibrary } from "../library/context";
import { ConnectionPanel } from "../components/ConnectionPanel";
import {
  isNative,
  manageImageCache,
  localStatus,
  pickLocalRoots,
  scanLocal,
  localRootAction,
  requestAede,
} from "../platform/desktop";

/** Registered folders, availability and explicit tasks are kept distinct. */
export function SettingsLibraries(props: { menu: MenuPreferences }) {
  const connection = createAccountConnection();
  const prefs = createToolPreferences();
  const full = () => prefs.value().full,
    threads = () => prefs.value().threads;
  const setFull = (full: boolean) => prefs.update({ full }),
    setThreads = (threads: number) => prefs.update({ threads });
  const library = useLibrary(),
    [error, setError] = createSignal(""),
    [busy, setBusy] = createSignal(false),
    [action, setAction] = createSignal(""),
    [message, setMessage] = createSignal("");
  const cacheArtists = createDemandCatalogue(
    "artists",
    () =>
      !library.demo && library.session()
        ? { source: library.source(), query: { sort: "name" } }
        : false,
    true,
  );
  const scan = library.scans;
  const task = scan.task,
    taskSource = scan.source;
  const status = createDiagnosticRead(() => !library.demo && {}, localStatus, {
    retainOnError: true,
  });
  const local = status.current;
  const administrative = () => library.serverSession()?.account.role === "admin";
  async function perform(work: () => Promise<unknown>, name = "", success = "") {
    if (busy()) return;
    setError("");
    setMessage("");
    setAction(name);
    setBusy(true);
    try {
      await work();
      await status.refetchAfterWrite();
      if (["start", "stop", "sync"].includes(name) && library.error()) setError(library.error());
      else if (success) setMessage(success);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
      setAction("");
    }
  }
  async function changeRoots(mutate: Parameters<typeof scan.change>[1]) {
    if (!library.localSession()) {
      await library.enableLocal();
      if (!library.localSession())
        throw new Error(library.error() || t("Démarrez Aède local pour gérer les dossiers."));
    }
    return scan.change("local", mutate, () => scanLocal(false, threads()));
  }
  async function addRoots() {
    return changeRoots(async (changed, current, owner) => {
      const before = local()?.roots ?? (await localStatus()).roots;
      if (!current()) return;
      const added = await pickLocalRoots(owner);
      if (!current()) return;
      if (typeof added === "boolean") {
        if (added) changed();
        return;
      }
      // Hosts predating the change result still return null.
      const after = (await localStatus()).roots;
      if (after.some((root) => !before.some((old) => old.path === root.path))) changed();
    });
  }
  async function removeRoot(path: string) {
    return changeRoots(async (changed, current, owner) => {
      const catalogue = await requestAede<{ catalog_loaded: boolean }>(
        "/api/v1/status",
        {},
        "GET",
        null,
        "local",
        owner,
      );
      if (!current()) return;
      await localRootAction(path, "remove");
      const after = await localStatus();
      if (after.roots.length || catalogue.catalog_loaded !== false) changed();
    });
  }
  async function refreshTask() {
    await perform(scan.refresh);
  }
  return (
    <div class="settings-libraries">
      <connection.Dialog />
      <Show when={prefs.error()}>
        <Feedback error message={prefs.error()} />
      </Show>
      <div class="settings-card">
        <h2>{t("Affichage de la bibliothèque")}</h2>
        <ArtistPublicationChoice
          value={prefs.value().artistPublicationView}
          onChange={(artistPublicationView) => prefs.update({ artistPublicationView })}
        />
        <ArtistAlbumOrderChoice
          value={prefs.value().artistAlbumOrder}
          onChange={(artistAlbumOrder) => prefs.update({ artistAlbumOrder })}
        />
        <label>
          {t("Éditions dans la discographie")}
          <ChoiceSelect
            label={t("Éditions dans la discographie")}
            value={prefs.value().artistEditionView}
            options={[
              { value: "grouped", label: t("Une fiche par album") },
              { value: "separate", label: t("Une fiche par édition") },
            ]}
            onChange={(value) =>
              prefs.update({ artistEditionView: value === "separate" ? "separate" : "grouped" })
            }
          />
        </label>
        <label>
          {t("Présentation de « Tout » dans Favoris et Notes")}
          <ChoiceSelect
            label={t("Présentation de « Tout » dans Favoris et Notes")}
            value={prefs.value().personalResultsView}
            onChange={(value) =>
              prefs.update({ personalResultsView: value === "sections" ? "sections" : "mixed" })
            }
            options={[
              { value: "mixed", label: t("Résultats mélangés") },
              { value: "sections", label: t("Sections séparées par type") },
            ]}
          />
        </label>
        <label>
          {t("Durée d’affichage des images du diaporama")}
          <ChoiceSelect
            label={t("Durée d’affichage des images du diaporama")}
            value={String(prefs.value().artistSlideshowSeconds)}
            onChange={(value) => prefs.update({ artistSlideshowSeconds: Number(value) })}
            options={artistSlideshowSeconds.map((seconds) => ({
              value: String(seconds),
              label: t("{0} s", seconds.toLocaleString(locale())),
            }))}
          />
        </label>
        <CoverSizeSettings
          preferences={prefs}
          menuOrder={props.menu.order}
          menuLabel={(section) => menuLabel(section, props.menu)}
        />
        <label>
          {t("Afficher l’index des albums à partir de")}
          <input
            type="number"
            min="0"
            max="1000000"
            step="1"
            value={prefs.value().albumAlphabetThreshold}
            onChange={(event) =>
              prefs.update({ albumAlphabetThreshold: Number(event.currentTarget.value) })
            }
          />
        </label>
        <p class="muted">
          {t(
            "Nombre d’albums dans la bibliothèque. 0 masque l’index. Disponible en liste et en grille.",
          )}
        </p>
        <label>
          {t("Afficher l’index des artistes à partir de")}
          <input
            type="number"
            min="0"
            max="1000000"
            step="1"
            value={prefs.value().artistAlphabetThreshold}
            onChange={(event) =>
              prefs.update({ artistAlphabetThreshold: Number(event.currentTarget.value) })
            }
          />
        </label>
        <p class="muted">
          {t("Nombre d’artistes dans la bibliothèque. 0 masque l’index des artistes.")}
        </p>
        <CheckboxRow
          checked={prefs.value().showMissingAlbums}
          onChange={(event) => prefs.update({ showMissingAlbums: event.currentTarget.checked })}
          labelProps={{ class: "check" }}
        >
          {t("Afficher les albums manquants dans les discographies")}
        </CheckboxRow>
        <p class="muted">
          {t(
            "L’affichage utilise les discographies déjà récupérées pour cette bibliothèque. Pour les obtenir, cochez « Discographies · albums manquants » dans Sources externes, puis lancez l’enrichissement.",
          )}
        </p>
      </div>
      <div class="settings-card">
        <h2>{t("Bibliothèque locale")}</h2>
        <p>
          {t(
            "Ajoutez vos dossiers, y compris les partages réseau déjà montés par votre système. Leur contenu rejoint le catalogue commun avec l’origine Local.",
          )}{" "}
        </p>
        <Show when={status.error() && status.error() !== error()}>
          <div class="error-retry">
            <Feedback error persistent message={status.error()} />
            <button type="button" disabled={status.pending()} onClick={() => void status.refetch()}>
              {t("Réessayer")}
            </button>
          </div>
        </Show>
        <div class="settings-actions">
          <ActionButton
            class="primary"
            busy={action() === "start"}
            disabled={
              busy() ||
              library.busy() ||
              library.demo ||
              status.pending() ||
              !!status.error() ||
              (!!library.localSession() && !!local()?.running)
            }
            onClick={() =>
              local()?.interactive_login && !library.localSession()
                ? connection.open("local")
                : void perform(
                    () => library.enableLocal(),
                    "start",
                    t("Aède local est démarré et son catalogue a été chargé."),
                  )
            }
          >
            {library.localSession() && local()?.running
              ? t("Aède local actif")
              : local()?.interactive_login
                ? t("Se connecter à Aède local")
                : t("Démarrer Aède local")}
          </ActionButton>
          <button
            disabled={busy() || !library.localSession()}
            onClick={() =>
              void perform(
                () => library.disableLocal(),
                "stop",
                t("Aède local est arrêté. Son catalogue reste consultable hors ligne."),
              )
            }
          >
            {t("Désactiver le moteur local")}{" "}
          </button>
          <button disabled={busy() || library.demo} onClick={() => void perform(addRoots, "roots")}>
            {t("Ajouter des dossiers…")}{" "}
          </button>
        </div>
        <p role="status">
          {library.localSession() && local()?.running
            ? t("Le moteur local est actif et connecté à Phémios.")
            : t("Le moteur local n’est pas connecté à Phémios.")}
        </p>
        <Show when={local()?.enabled && !local()?.running}>
          <p class="notice">
            {t(
              local()?.interactive_login
                ? "Connectez-vous au compte local pour démarrer Aède et accéder à la bibliothèque."
                : "Le moteur local est arrêté. Reconnectez-le pour lire ou modifier la bibliothèque.",
            )}{" "}
          </p>
        </Show>
        <p class="muted">
          {t(
            "Ajouter, retirer ou exclure des dossiers lance automatiquement un scan après le lot de modifications. Les fichiers audio et les annotations sont conservés.",
          )}{" "}
        </p>
        <ul class="root-list">
          <For each={local()?.roots}>
            {(root) => (
              <li>
                <div>
                  <strong>{root.path}</strong>
                  <small>
                    {root.available ? t("Disponible") : t("Indisponible · catalogue conservé")}
                    {root.mount ? ` · ${root.mount}` : ""}
                  </small>
                </div>
                <button
                  class="icon-button quiet"
                  title={t("Retirer le dossier")}
                  aria-label={t("Retirer le dossier")}
                  disabled={busy() || library.demo}
                  onClick={() => void perform(() => removeRoot(root.path))}
                >
                  <Icon name="minus" />
                </button>
              </li>
            )}
          </For>
        </ul>

        <ExcludedFolders
          disabled={
            busy() ||
            (taskSource() === "local" && ["queued", "running"].includes(task()?.status ?? ""))
          }
        />
        <div class="settings-actions">
          <ActionButton
            busy={action() === "scan"}
            disabled={
              busy() ||
              library.busy() ||
              !library.localSession() ||
              !local()?.roots.length ||
              ["queued", "running"].includes(task()?.status ?? "")
            }
            onClick={() =>
              void perform(
                () => scan.start("local", () => scanLocal(full(), threads())),
                "scan",
                t("Scan lancé. Le catalogue sera actualisé à la fin de la tâche."),
              )
            }
          >
            {t("Scanner les dossiers")}
          </ActionButton>
          <ActionButton
            busy={action() === "sync"}
            disabled={busy() || library.busy() || !library.localSession()}
            onClick={() =>
              void perform(
                () => library.sync("local"),
                "sync",
                t("Le catalogue local connu par Aède a été rechargé dans Phémios."),
              )
            }
          >
            {t("Recharger le catalogue local")}
          </ActionButton>
        </div>
        <p class="muted">
          {t("Scanner les dossiers recherche les fichiers ajoutés, déplacés ou retirés.")}
          <br />
          {t(
            "Recharger le catalogue actualise uniquement les informations déjà connues par Aède, sans parcourir vos fichiers.",
          )}
        </p>
        <Feedback message={message()} onClose={() => setMessage("")} />
        <small class="settings-persistence">
          {t("Les options sont enregistrées automatiquement.")}
        </small>
        <CheckboxRow
          checked={full()}
          onChange={(e) => setFull(e.currentTarget.checked)}
          labelProps={{ class: "check" }}
        >
          {t("Relire tous les fichiers")}{" "}
        </CheckboxRow>
        <label>
          {t("Threads (0 = automatique)")}{" "}
          <input
            type="number"
            min="0"
            max="64"
            value={threads()}
            onInput={(e) => setThreads(e.currentTarget.valueAsNumber)}
          />
        </label>
      </div>
      <div class="settings-card">
        <h2>{t("Serveur Aède")}</h2>
        <ConnectionPanel />
        <ServerCacheSettings />
        <Show when={administrative()}>
          <ServerRoots
            busy={
              busy() ||
              (taskSource() === "server" && ["queued", "running"].includes(task()?.status ?? ""))
            }
            revision={
              taskSource() === "server" && task()?.status === "completed" ? task()!.task_id : 0
            }
            scan={() =>
              void perform(async () => {
                await scan.start("server", (owner) =>
                  requestAede<{ task_id: number; status: "queued" }>(
                    "/api/admin/v1/scan",
                    {},
                    "POST",
                    { full: full(), threads: threads() },
                    "server",
                    owner,
                  ),
                );
              })
            }
          />
        </Show>
      </div>
      <Show when={isNative()}>
        <ImageCacheSettings
          artists={
            cacheArtists.active()
              ? (cacheArtists.current()?.items ?? [])
              : library
                  .artists()
                  .filter((row) => referenceSource(row.reference) === library.source())
          }
          artistsPending={cacheArtists.pending()}
          artistsError={cacheArtists.error()}
          request={(action) =>
            action.kind === "refresh_artist"
              ? library.refreshArtistImages(action.reference)
              : manageImageCache(action)
          }
        />
      </Show>
      <Show when={task()}>
        {(current) => (
          <div class="settings-card">
            <h2>
              {t("Tâche Aède ·")} {taskSource() === "local" ? t("Local") : t("Serveur")}
            </h2>
            <p>
              #{current().task_id} · {current().status}
            </p>
            <div class="settings-actions">
              <button disabled={busy()} onClick={() => void refreshTask()}>
                {t("Actualiser la progression")}{" "}
              </button>
              <button
                disabled={busy() || !["queued", "running"].includes(current().status)}
                onClick={() => void perform(scan.cancel)}
              >
                {t("Annuler la tâche")}{" "}
              </button>
            </div>
            <Show when={current().result}>
              <pre>{current().result?.stdout || current().result?.stderr}</pre>
            </Show>
            <Show when={current().error}>
              <Feedback error message={current().error?.message ?? ""} />
            </Show>
          </div>
        )}
      </Show>
      <Feedback error message={error()} onClose={() => setError("")} />
    </div>
  );
}

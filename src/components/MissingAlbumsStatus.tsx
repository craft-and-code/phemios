import { Feedback } from "./Feedback";
import { RefreshButton } from "./RefreshButton";
import { createMemo, createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { useLibrary } from "../library/context";
/** Reversible suggestions retain MusicBrainz evidence and the originating account. */
export function MissingAlbumsStatus(props: { artist?: string }) {
  const library = useLibrary(),
    [error, setError] = createSignal(""),
    [busy, setBusy] = createSignal(false);
  const refreshIdentity = createMemo(() => ({
    local: library.localSession(),
    server: library.serverSession(),
  }));
  const suggestions = createMemo(() =>
    library.missing.rows().filter((row) => !props.artist || row.artist === props.artist),
  );
  const rows = createMemo(() => suggestions().filter((row) => row.set_aside));
  const visible = createMemo(() => suggestions().filter((row) => !row.set_aside));
  const failed = () => visible().filter((row) => library.missingArtwork.status(row) === "failed");
  const counted = (status: string) =>
    visible().filter((row) => library.missingArtwork.status(row) === status).length;
  return (
    <div
      class="missing-status"
      hidden={!visible().length && !rows().length && !library.missing.errors().length && !error()}
    >
      <Show when={visible().length}>
        <p class="missing-notice cover-status" role="status">
          <span>
            {t(
              "Pochettes chargées : {0} · indisponibles : {1} · échecs : {2}",
              counted("ready"),
              counted("absent"),
              failed().length,
            )}
          </span>
          <Show when={counted("loading")}>
            <span>{t("Téléchargement en cours…")}</span>
          </Show>
          <Show
            when={
              failed().length || counted("absent") || counted("loading") || counted("cancelled")
            }
          >
            <RefreshButton
              identity={refreshIdentity()}
              label={t("Réessayer les pochettes")}
              busy={counted("loading") > 0}
              onCancel={() => library.missingArtwork.cancel(visible())}
              onRefresh={() =>
                Promise.all(
                  visible()
                    .filter((row) =>
                      ["failed", "absent", "cancelled"].includes(
                        library.missingArtwork.status(row),
                      ),
                    )
                    .map((row) => library.missingArtwork.load(row, true)),
                )
              }
            />
          </Show>
        </p>
        <Show when={counted("unsupported")}>
          <p class="notice">
            {t(
              "Ce serveur ne télécharge pas encore les pochettes manquantes. Mettez à jour puis redémarrez Aède.",
            )}
          </p>
        </Show>
      </Show>
      <For each={library.missing.errors()}>
        {(message) => (
          <p class="notice missing-notice" role="status">
            <span>{message}</span>
            <button onClick={() => library.missing.refetch()}>{t("Réessayer")}</button>
          </p>
        )}
      </For>
      <Show when={rows().length}>
        <details>
          <summary>{t("Suggestions masquées ({0})", rows().length)}</summary>
          <ul>
            <For each={rows()}>
              {(row) => (
                <li>
                  <span>
                    {row.artist_name} · {row.title}
                  </span>
                  <button
                    disabled={
                      busy() ||
                      library.missing.pending(row) ||
                      library.sessionFor(row.artist)?.account.role === "auditor"
                    }
                    onClick={async () => {
                      setBusy(true);
                      setError("");
                      try {
                        await library.missing.decide(row, false);
                      } catch (failure) {
                        setError(String(failure));
                      } finally {
                        setBusy(false);
                      }
                    }}
                  >
                    {t("Rétablir")}
                  </button>
                </li>
              )}
            </For>
          </ul>
        </details>
      </Show>
      <Show when={error()}>
        <Feedback error message={error()} />
      </Show>
      <Show when={visible().length}>
        <small>
          {t(
            "Manquants : albums studio issus des discographies MusicBrainz récupérées, absents de cette bibliothèque.",
          )}{" "}
          {t(
            "L’affichage utilise les discographies déjà récupérées pour cette bibliothèque. Pour les obtenir, cochez « Discographies · albums manquants » dans Sources externes, puis lancez l’enrichissement.",
          )}
        </small>
      </Show>
    </div>
  );
}

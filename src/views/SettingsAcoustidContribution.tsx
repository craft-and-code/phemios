import { createEffect, createMemo, createSignal, For, on, onCleanup, Show } from "solid-js";
import { CheckboxRow } from "../../packages/ui/CheckboxRow";
import { AcoustidContributionView } from "../components/AcoustidContributionView";
import { ActionButton } from "../components/ActionButton";
import { ConfirmationDialog } from "../components/ConfirmationDialog";
import { Feedback } from "../components/Feedback";
import { PageLoader } from "../components/PageLoader";
import { t } from "../i18n";
import {
  contributeTracks,
  readContribution,
  sendContribution,
  type ContributionOutcome,
  type ContributionTrack,
} from "../library/acoustid-contribution";
import { useLibrary } from "../library/context";
import { createDiagnosticRead } from "../library/diagnostic-read";
import { sourceLabel, type SourceId } from "../library/sources";
import { createToolPreferences } from "../library/tool-preferences";

/** Contributing is a choice of each account, off by default. Turning it on sends nothing. */
export function SettingsAcoustidContribution() {
  const library = useLibrary();
  const prefs = createToolPreferences();
  const enabled = () => prefs.value().contributeFingerprints;
  const sources = () =>
    (["local", "server"] as const).filter(
      (source) =>
        (source === "local" ? library.localSession() : library.serverSession())?.account.role ===
        "admin",
    );
  return (
    <section class="acoustid-contribution-settings">
      <h3>{t("Contribuer à AcoustID")}</h3>
      <p class="muted">
        {t(
          "AcoustID est une base publique qui reconnaît un enregistrement à partir de son empreinte sonore. Vos pistes peuvent aider d’autres personnes à identifier des éditions rares.",
        )}
      </p>
      <p class="muted">
        {t(
          "Une contribution contient l’empreinte, la durée et l’identifiant MusicBrainz de l’enregistrement. Elle devient publique et réutilisable par tous, et AcoustID la rattache à votre compte. Les noms de fichiers, les tags, les notes et l’historique d’écoute ne sont jamais envoyés.",
        )}
      </p>
      <CheckboxRow
        checked={enabled()}
        disabled={library.demo || !sources().length}
        onChange={(event) => prefs.update({ contributeFingerprints: event.currentTarget.checked })}
        labelProps={{ class: "check" }}
      >
        {t("Me proposer des pistes à envoyer à AcoustID")}
      </CheckboxRow>
      <small class="muted">
        {t(
          "Activer cette option n’envoie rien. Vous choisissez les pistes et lancez chaque envoi.",
        )}
      </small>
      <Feedback error persistent message={prefs.error()} />
      <Show when={enabled()}>
        <For each={sources()}>{(source) => <ContributionLibrary source={source} />}</For>
      </Show>
    </section>
  );
}

function summary(outcome: ContributionOutcome, tracks: readonly ContributionTrack[]): string {
  const count = (status: string) => outcome.results.filter((row) => row.status === status).length;
  const lines = [
    t("{0} pistes reçues par AcoustID, qui les traitera plus tard.", count("accepted")),
  ];
  const titles = new Map(tracks.map((track) => [track.reference, track.title]));
  const reasons = {
    refused: t("non retenue par AcoustID"),
    file_changed: t("fichier modifié ou absent ; lancez un scan"),
    unreadable: t("empreinte impossible à calculer"),
    unavailable: t("plus proposée"),
  };
  for (const row of outcome.results)
    if (row.status !== "accepted")
      lines.push(`${titles.get(row.reference) ?? row.reference} : ${reasons[row.status]}`);
  if (outcome.stopped) lines.push(t("Envoi arrêté. Les autres pistes n’ont pas été envoyées."));
  if (outcome.error) lines.push(outcome.error);
  return lines.join("\n");
}

function ContributionLibrary(props: { source: SourceId }) {
  const library = useLibrary();
  const scope = createMemo(() => {
    const owner = props.source === "local" ? library.localSession() : library.serverSession();
    return owner?.account.role === "admin" ? { source: props.source, owner } : undefined;
  });
  const [open, setOpen] = createSignal(false);
  const [offset, setOffset] = createSignal(0);
  const [chosen, setChosen] = createSignal<ReadonlySet<string>>(new Set());
  const [confirming, setConfirming] = createSignal(false);
  const [progress, setProgress] = createSignal<{ done: number; total: number }>();
  const [stopping, setStopping] = createSignal(false);
  const [result, setResult] = createSignal({ message: "", failed: false });
  let alive = true;
  onCleanup(() => (alive = false));
  createEffect(
    on(scope, () => {
      setOpen(false);
      setOffset(0);
      setConfirming(false);
      setProgress(undefined);
      setStopping(false);
      setResult({ message: "", failed: false });
    }),
  );
  const read = createDiagnosticRead(
    () => {
      const held = scope();
      return open() && held ? { ...held, offset: offset() } : false;
    },
    (key, admission) => readContribution(key.source, key.owner, key.offset, admission.current),
  );
  // A conflicting identity is offered unticked: it needs a decision of its own.
  createEffect(
    on(read.current, (page) => {
      setConfirming(false);
      setChosen(
        new Set(page?.items.filter((row) => !row.conflict).map((row) => row.reference) ?? []),
      );
    }),
  );
  const selected = () => read.current()?.items.filter((row) => chosen().has(row.reference)) ?? [];
  async function send() {
    const held = scope(),
      tracks = selected();
    setConfirming(false);
    if (!held || !tracks.length || progress()) return;
    const current = () => alive && scope() === held;
    setStopping(false);
    setResult({ message: "", failed: false });
    setProgress({ done: 0, total: tracks.length });
    const outcome = await contributeTracks({
      references: tracks.map((track) => track.reference),
      send: (references) => sendContribution(held.source, held.owner, references),
      proceed: () => current() && !stopping(),
      progress: (done) => {
        if (current()) setProgress({ done, total: tracks.length });
      },
    });
    if (!current()) return;
    setProgress(undefined);
    setStopping(false);
    setResult({
      message: summary(outcome, tracks),
      failed: !!outcome.error || outcome.results.some((row) => row.status !== "accepted"),
    });
    setOffset(0);
    await read.refetchAfterWrite();
  }
  return (
    <Show when={scope()}>
      <section class="source-review-library">
        <div class="source-review-heading">
          <strong>{sourceLabel(props.source)}</strong>
          <ActionButton
            icon="refresh"
            busy={read.loading()}
            disabled={read.pending() || !!progress()}
            onClick={() => (open() ? void read.refetch() : setOpen(true))}
          >
            {open() ? t("Actualiser la liste") : t("Voir les pistes à proposer")}
          </ActionButton>
        </div>
        <Feedback error persistent message={read.error()} />
        <Feedback
          persistent
          inline
          error={result().failed}
          message={result().message}
          onClose={() => setResult({ message: "", failed: false })}
        />
        <Show when={read.loading() && !read.current()}>
          <PageLoader inline label={t("Chargement des pistes…")} />
        </Show>
        <Show when={read.current()}>
          {(page) => (
            <AcoustidContributionView
              page={page()}
              chosen={chosen()}
              progress={progress()}
              stopping={stopping()}
              onChoose={(references, add) =>
                setChosen((held) => {
                  const next = new Set(held);
                  for (const reference of references)
                    if (add) next.add(reference);
                    else next.delete(reference);
                  return next;
                })
              }
              onOffset={setOffset}
              onSend={() => setConfirming(true)}
              onStop={() => setStopping(true)}
            />
          )}
        </Show>
        <Show when={confirming()}>
          <ConfirmationDialog
            title={t("Envoyer {0} pistes à AcoustID ?", selected().length)}
            description={t(
              "Leurs empreintes, durées et identifiants MusicBrainz deviendront publics. Phémios ne peut pas les retirer ensuite.",
            )}
            confirmLabel={t("Envoyer")}
            onCancel={() => setConfirming(false)}
            onConfirm={() => void send()}
          />
        </Show>
      </section>
    </Show>
  );
}

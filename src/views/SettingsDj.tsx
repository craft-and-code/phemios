import { createEffect, createMemo, createSignal, on, onCleanup } from "solid-js";
import { DjSettingsView } from "../components/DjSettingsView";
import {
  defaultDjSettings,
  djStorageKey,
  editDjSettings,
  parseDjSettings,
  type DjSettings,
  type DjTurn,
  type DjPreviewContext,
} from "../dj/settings";
import { locale, t } from "../i18n";
import { createAssistantConfiguration } from "../library/assistant";
import { useLibrary } from "../library/context";
import { referenceSource } from "../library/sources";
import { generateDjPreview } from "../platform/desktop";

/** Save device settings and generate a script only on request. */
export function SettingsDj(props: { onConfigure: () => void }) {
  const library = useLibrary();
  const assistant = createAssistantConfiguration("assistant_dj_dialogue_v1");
  const [settings, setSettings] = createSignal(defaultDjSettings);
  const [programme, setProgramme] = createSignal<DjPreviewContext["kind"]>("fictional");
  const [listener, setListener] = createSignal("");
  const [turns, setTurns] = createSignal<DjTurn[]>([]);
  let take = 0;
  const [busy, setBusy] = createSignal(false);
  const [message, setMessage] = createSignal("");
  const [error, setError] = createSignal("");
  const [unreadable, setUnreadable] = createSignal(false);
  const [storageError, setStorageError] = createSignal("");
  let alive = true;
  onCleanup(() => {
    alive = false;
  });
  try {
    const saved = localStorage.getItem(djStorageKey);
    if (saved !== null) {
      const value: unknown = JSON.parse(saved);
      if (!value || typeof value !== "object" || Array.isArray(value)) setUnreadable(true);
      else setSettings(parseDjSettings(value));
    }
  } catch {
    setUnreadable(true);
  }

  const player = library.player;
  const playback = createMemo(
    () => {
      const { status, index, reference, repeat } = player.state();
      return { active: status === "playing" || status === "paused", index, reference, repeat };
    },
    undefined,
    {
      equals: (a, b) =>
        a.active === b.active &&
        a.index === b.index &&
        a.reference === b.reference &&
        a.repeat === b.repeat,
    },
  );
  const queue = createMemo(() => {
    const state = playback();
    if (library.accountChanging() || !state.active || !state.reference.startsWith("track:")) return;
    const source = referenceSource(state.reference);
    const owner = library.sessionFor(state.reference);
    const session = owner?.nativeSession;
    if (
      !owner ||
      !session ||
      owner.account.role === "auditor" ||
      !library.parental.available(source)
    )
      return;
    const rows = player.queue();
    const offset = rows.findIndex(
      (row) => row.index === state.index && row.reference === state.reference,
    );
    const current = rows[offset];
    if (!current || current.video || current.radio) return;
    const next =
      state.repeat === "one"
        ? current
        : (rows[offset + 1] ?? (state.repeat === "all" ? rows[0] : undefined));
    const upcoming =
      next?.reference.startsWith("track:") &&
      !next.video &&
      !next.radio &&
      referenceSource(next.reference) === source
        ? { title: next.title, artist: next.artist }
        : undefined;
    return {
      source,
      session,
      tracks: {
        current: { title: current.title, artist: current.artist },
        ...(upcoming ? { next: upcoming } : {}),
      },
    };
  });

  // A new scope retires both the visible dialogue and any unfinished provider request.
  const scope = createMemo(() => ({
    connection: assistant()?.config,
    language: locale(),
    source: library.source(),
    local: library.localSession(),
    server: library.serverSession(),
    changing: library.accountChanging(),
    policy: library.parental.viewScope(),
    programme: programme(),
    live: programme() === "queue" ? queue() : undefined,
  }));

  function clearTakes() {
    setTurns([]);
    setError("");
    take = 0;
  }
  function reset() {
    clearTakes();
    setListener("");
  }
  createEffect(on(scope, reset, { defer: true }));

  function save() {
    if (unreadable()) return;
    setMessage("");
    setStorageError("");
    try {
      localStorage.setItem(djStorageKey, JSON.stringify(parseDjSettings(settings())));
      setMessage(t("Configuration enregistrée sur cet appareil."));
    } catch {
      setStorageError(t("Impossible d’enregistrer les réglages du DJ."));
    }
  }

  function update(patch: Partial<DjSettings>) {
    setSettings((previous) => editDjSettings(previous, patch));
    // Frequency is reserved for automatic playback and has no bearing on the preview.
    if (Object.keys(patch).some((key) => key !== "cadence")) clearTakes();
    setMessage("");
  }

  async function generate() {
    const held = scope();
    const { live, language } = held;
    const options = settings();
    const current = () => alive && scope() === held && settings() === options;
    if (busy() || assistant.loading || !held.connection || held.changing) return;
    if (held.programme === "queue" && !live) return;
    const { character, partner, style, placement, length, topics } = options;
    const direction = options.profiles[character]?.trim();
    const partnerDirection = partner && options.profiles[partner]?.trim();
    const instructions = options.instructions[character]?.trim();
    const partnerInstructions = partner && options.instructions[partner]?.trim();
    const input = listener().trim();
    const brief = {
      character,
      partner,
      ...(direction ? { direction } : {}),
      ...(partnerDirection ? { partnerDirection } : {}),
      ...(instructions ? { instructions } : {}),
      ...(partnerInstructions ? { partnerInstructions } : {}),
      style,
      placement,
      length,
      topics,
      language,
      listener: input,
      recent: turns(),
      take: take++,
    };
    setError("");
    setBusy(true);
    try {
      const script = live
        ? await generateDjPreview(
            brief,
            { kind: "queue", ...live.tracks },
            { source: live.source, session: live.session },
          )
        : await generateDjPreview(brief, { kind: "fictional" });
      if (current()) {
        setTurns([...brief.recent, { listener: input, script }].slice(-3));
        setListener("");
      }
    } catch (failure) {
      if (current()) setError(t(failure instanceof Error ? failure.message : String(failure)));
    } finally {
      if (alive) setBusy(false);
    }
  }

  return (
    <DjSettingsView
      value={settings()}
      model={assistant()?.config?.model}
      supported={!!assistant()?.supported}
      loading={assistant.loading}
      busy={busy()}
      queue={queue()?.tracks}
      programme={programme()}
      listener={listener()}
      turns={turns()}
      onProgramme={setProgramme}
      onListener={setListener}
      onReset={reset}
      message={message()}
      unreadable={unreadable()}
      storageError={
        unreadable()
          ? t(
              "Réglages DJ illisibles. Réinitialisez-les pour pouvoir les remplacer sur cet appareil.",
            )
          : storageError()
      }
      error={error() || assistant()?.error || ""}
      onChange={update}
      onSave={save}
      onRestoreDefaults={() => {
        setUnreadable(false);
        setStorageError("");
        update(defaultDjSettings);
      }}
      onConfigure={props.onConfigure}
      onPreview={generate}
    />
  );
}

import { M3UOptionsDialog } from "./M3UOptionsDialog";
import { createSignal, For, Show } from "solid-js";
import { t } from "../i18n";
import { ActionButton } from "./ActionButton";
import { Icon } from "./Icon";
import { generationSteps, type GenerationStep } from "../library/generation-policy";
/** Whole-library actions share one admission gate and one loader owned by the active action. */
export function LibraryGenerations(props: {
  enabled: boolean;
  lyricsSupported?: boolean;
  reserved: boolean;
  action?: GenerationStep | "all" | undefined;
  onStart: (steps: readonly GenerationStep[], scope?: "album" | "artist" | "both") => void;
  onCancel: () => void;
  cancellable: boolean;
}) {
  const [pending, setPending] = createSignal<readonly GenerationStep[]>();
  const [scope, setScope] = createSignal<"album" | "artist" | "both">("album");
  function start(steps: readonly GenerationStep[]) {
    if (steps.includes("m3u")) setPending([...steps]);
    else props.onStart(steps);
  }
  const labels = {
    analyze: t("Analyses FlacCompagnon"),
    spectrum: t("Spectrogrammes"),
    m3u: t("Listes M3U"),
    lyrics: t("Paroles"),
  };
  const icons = {
    analyze: "graph",
    spectrum: "spectrum",
    m3u: "playlist",
    lyrics: "lyrics-download",
  };
  return (
    <div class="library-generations">
      <Show when={pending()}>
        <M3UOptionsDialog
          library
          includeExcluded={false}
          onInclude={() => {}}
          scope={scope()}
          onScope={setScope}
          onCancel={() => setPending(undefined)}
          onConfirm={() => {
            const steps = pending();
            setPending(undefined);
            if (steps && props.enabled && !props.reserved) props.onStart(steps, scope());
          }}
        />
      </Show>
      <div class="generation-actions">
        <For each={generationSteps}>
          {(step) => (
            <ActionButton
              icon={icons[step]}
              busy={props.action === step}
              disabled={
                !props.enabled ||
                props.reserved ||
                (step === "lyrics" && props.lyricsSupported === false)
              }
              onClick={() => start([step])}
            >
              {labels[step]}
            </ActionButton>
          )}
        </For>
        <ActionButton
          icon="layers"
          class="primary"
          busy={props.action === "all"}
          disabled={!props.enabled || props.reserved || props.lyricsSupported === false}
          onClick={() => start(generationSteps)}
        >
          {t("Tout lancer")}
        </ActionButton>
        <Show when={props.cancellable}>
          <button
            type="button"
            class="icon-button"
            title={t("Arrêter les générations")}
            aria-label={t("Arrêter les générations")}
            onClick={props.onCancel}
          >
            <Icon name="stop" />
          </button>
        </Show>
      </div>
    </div>
  );
}

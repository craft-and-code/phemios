import { Feedback } from "../Feedback";
import { createSignal, onCleanup, Show } from "solid-js";
import { ChoiceSelect } from "../../../packages/ui/ChoiceSelect";
import { Icon } from "../Icon";
import { t } from "../../i18n";
import { homeRandomKinds, type HomeRandomKind } from "../../home/settings";
import type { HomeDashboardProps } from "./types";
const labels = {
  artist: "Artiste",
  album: "Album",
  track: "Piste",
  radio: "Radio (mes favoris)",
  collection: "Collection",
};
/** Both Home entry points use the same host-owned random preference and busy state. */
export function RandomPlayback(props: { host: HomeDashboardProps; compact?: boolean }) {
  let dice: HTMLSpanElement | undefined, animation: Animation | undefined;
  const [rolling, setRolling] = createSignal(false);
  onCleanup(() => animation?.cancel());
  async function roll() {
    if (!props.host.onRandomPlay || rolling() || props.host.randomBusy) return;
    setRolling(true);
    animation = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? undefined
      : dice?.animate(
          [
            { transform: "rotate(0) scale(1)" },
            { transform: "rotate(180deg) scale(1.25)" },
            { transform: "rotate(360deg) scale(1)" },
          ],
          { duration: 600, easing: "ease-out" },
        );
    try {
      await props.host.onRandomPlay(animation?.finished ?? Promise.resolve());
    } finally {
      setRolling(false);
    }
  }
  return (
    <div class="home-random" classList={{ "home-random-compact": props.compact }}>
      <Show when={!props.compact}>
        <ChoiceSelect
          label={t("Lecture au hasard")}
          value={props.host.randomKind ?? "album"}
          options={homeRandomKinds.map((value) => ({ value, label: t(labels[value]) }))}
          disabled={!!props.host.busy || !!props.host.randomBusy}
          onChange={(value) => props.host.onRandomKindChange?.(value as HomeRandomKind)}
        />
      </Show>
      <button
        type="button"
        class="home-random-button"
        disabled={!props.host.onRandomPlay || props.host.randomBusy || rolling()}
        onClick={() => void roll()}
      >
        <span
          ref={(element) => {
            dice = element;
          }}
        >
          <Icon name="dice" />
        </span>
        <span>{props.compact ? t("Au hasard") : t("Lancer les Dés")}</span>
      </button>
      <Show when={!props.compact && props.host.randomError}>
        <Feedback error message={props.host.randomError ?? ""} />
      </Show>
    </div>
  );
}

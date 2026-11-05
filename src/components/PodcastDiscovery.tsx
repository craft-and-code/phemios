import { createResource, createSignal, createEffect, on, Show } from "solid-js";
import { PageLoader } from "./PageLoader";
import { PodcastDirectoryView } from "./PodcastDirectoryView";
import { createPodcastDirectory, type PodcastShow } from "../podcasts/directory";
import { browsePodcastDirectory, getRuntimeInfo } from "../platform/desktop";
import { locale } from "../i18n";
/** Mounted only by the explicit Discover action; it never starts media or bypasses RSS acquisition. */
export function PodcastDiscovery(props: {
  selected?: string | undefined;
  owner: () => unknown;
  canSubscribe: boolean;
  subscribing: boolean;
  onChoose: (show: PodcastShow) => void;
}) {
  const [country, setCountry] = createSignal(locale() === "fr" ? "fr" : "gb"),
    [term, setTerm] = createSignal("");
  const [runtime] = createResource(getRuntimeInfo);
  const directory = createPodcastDirectory(props.owner, browsePodcastDirectory);
  const available = () => runtime()?.capabilities?.includes("podcast_directory") === true;
  createEffect(
    on(available, (ready) => {
      if (ready) void directory.load(country(), "");
    }),
  );
  return (
    <Show when={!runtime.loading} fallback={<PageLoader />}>
      <PodcastDirectoryView
        selected={props.selected}
        country={country()}
        term={term()}
        data={directory.data()}
        busy={directory.busy()}
        error={directory.error() || (runtime.error ? String(runtime.error) : "")}
        available={available()}
        canSubscribe={props.canSubscribe}
        subscribing={props.subscribing}
        onCountry={(value) => {
          setCountry(value);
          setTerm("");
          void directory.load(value, "");
        }}
        onTerm={setTerm}
        onSearch={() => void directory.load(country(), term())}
        onRefresh={() => {
          setTerm("");
          void directory.load(country(), "", true);
        }}
        onChoose={props.onChoose}
      />
    </Show>
  );
}

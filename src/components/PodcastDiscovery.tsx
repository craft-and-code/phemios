import { createResource, createEffect, on, onCleanup, Show } from "solid-js";
import { PageLoader } from "./PageLoader";
import { PodcastDirectoryView } from "./PodcastDirectoryView";
import type { createPodcastDirectory, PodcastShow } from "../podcasts/directory";
import { getRuntimeInfo } from "../platform/desktop";
/** Mounted only by the explicit Discover action; it never starts media or bypasses RSS acquisition. */
export function PodcastDiscovery(props: {
  selected?: string | undefined;
  directory: ReturnType<typeof createPodcastDirectory>;
  canSubscribe: boolean;
  subscribing: boolean;
  onChoose: (show: PodcastShow) => void;
}) {
  const directory = props.directory;
  const { country, setCountry, term, setTerm } = directory;
  const [runtime] = createResource(getRuntimeInfo);
  onCleanup(directory.cancel);
  const available = () => runtime()?.capabilities?.includes("podcast_directory") === true;
  createEffect(
    on(available, (ready) => {
      if (ready && !directory.initialized()) void directory.load(country(), term());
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
        onReload={() => void directory.load(country(), directory.data()?.term ?? "", true)}
        onChoose={props.onChoose}
      />
    </Show>
  );
}

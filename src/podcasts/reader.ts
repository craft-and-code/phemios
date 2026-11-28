import { createEffect, createSignal, on, onCleanup, type Accessor } from "solid-js";
import { acquirePodcastFeed } from "./acquisition";
import { parsePodcastFeed, validatedPodcast, type Podcast } from "./feed";
type ReadAction = "preview" | "subscribe" | "refresh";
/** Preview and subscription share one guarded acquisition; browsing never writes account state. */
export function createPodcastReader(options: {
  owner: Accessor<unknown>;
  selected: Accessor<string>;
  writable: () => boolean;
  capture: () => {
    current: () => boolean;
    save: (feed: Podcast, current: () => boolean) => Promise<boolean>;
  };
  resolve: (url: string) => Promise<string>;
  read: (url: string) => Promise<string>;
  allowed: (url: string) => boolean;
  saved: (feed: Podcast) => void;
  previewed?: (feed: Podcast) => void;
  decode?: typeof parsePodcastFeed;
}) {
  const [busy, setBusy] = createSignal<"" | ReadAction>(""),
    [error, setError] = createSignal("");
  let revision = 0,
    alive = true,
    refreshSelection: string | undefined;
  function cancel() {
    revision++;
    refreshSelection = undefined;
    setBusy("");
    setError("");
  }
  createEffect(
    on(
      options.owner,
      () => {
        cancel();
      },
      { defer: true },
    ),
  );
  createEffect(
    on(
      options.selected,
      () => {
        if (busy() === "refresh" && refreshSelection !== options.selected()) cancel();
      },
      { defer: true },
    ),
  );
  onCleanup(() => {
    alive = false;
    cancel();
  });
  async function run(
    action: ReadAction,
    acquire: (current: () => boolean) => Promise<Podcast | undefined>,
  ) {
    if (busy() || (action !== "preview" && !options.writable())) return;
    const actor = action === "preview" ? undefined : options.capture(),
      ticket = ++revision,
      owner = options.owner(),
      selected = options.selected();
    const current = () =>
      alive &&
      owner === options.owner() &&
      (!actor || actor.current()) &&
      ticket === revision &&
      (action !== "refresh" || selected === options.selected());
    refreshSelection = action === "refresh" ? selected : undefined;
    setBusy(action);
    setError("");
    try {
      const data = await acquire(current);
      if (!data || !current() || !options.allowed(data.url)) return;
      if (action === "preview") {
        options.previewed?.(data);
        return true;
      }
      if (actor && (await actor.save(data, current)) && current()) {
        options.saved(data);
        return true;
      }
    } catch (failure) {
      if (current()) setError(String(failure));
    } finally {
      if (current()) setBusy("");
    }
  }
  function load(value: string, action: ReadAction = "subscribe", artwork?: string) {
    return run(action, async (current) => {
      const result = await acquirePodcastFeed(value, {
        resolve: options.resolve,
        read: options.read,
        current,
        allowed: options.allowed,
      });
      if (!result) return;
      const feed = (options.decode ?? parsePodcastFeed)(result.xml, result.url);
      return feed.image || !artwork ? feed : validatedPodcast({ ...feed, image: artwork });
    });
  }
  function subscribe(feed: Podcast) {
    return run("subscribe", async () => feed);
  }
  /** Explicit recovery reuses ordinary refresh and stops on cancellation, owner change or failure. */
  async function refreshAll(feeds: readonly Podcast[]) {
    if (!alive || busy()) return;
    const held = options.owner();
    for (const feed of feeds) {
      const before = revision;
      const updated = await load(feed.url, "refresh", feed.image);
      if (!updated || !alive || options.owner() !== held || revision !== before + 1) return;
    }
  }
  return { busy, error, cancel, load, subscribe, refreshAll };
}

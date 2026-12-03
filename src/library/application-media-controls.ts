import { readPodcastFeed, searchRadio } from "../platform/desktop";
import { parseStations, type Station } from "../radio/directory";
import { parsePodcastFeed, podcastUrl } from "../podcasts/feed";
import { readMtvCatalog } from "../mtv/catalog";
import { applicationPage } from "./application-controls";
import type { useLibrary } from "./context";
type Library = ReturnType<typeof useLibrary>;
/** Explicit public provider requests still pass through the ordinary account/media admission. */
export function installMediaApplicationControls(library: Library) {
  const describeStation = (row: Station | undefined) =>
    row
      ? {
          uuid: row.uuid,
          name: row.name.slice(0, 512),
          country: row.country.slice(0, 128),
          codec: row.codec.slice(0, 64),
          bitrate: row.bitrate,
        }
      : null;
  const describeDevice = (row: { name: string; endpoint: string } | undefined) =>
    row ? { name: row.name.slice(0, 512), endpoint: row.endpoint } : null;
  const controls = library.applicationControls,
    radios = new Map<string, Station>();
  controls.register("radio", async (command, admission) => {
    if (!library.parental.radioAllowed()) throw Error("Radio is unavailable for this account");
    if (command.operation === "status")
      return {
        kind: "radio",
        status: library.radio.status(),
        station: describeStation(library.radio.station()),
        error: library.radio.error(),
      };
    if (command.operation === "search") {
      if (!command.query?.trim() || command.query.length > 512)
        throw Error("Supply a radio search");
      const page = parseStations(
        await searchRadio(command.query, "", "", command.offset ?? 0, true),
      );
      if (!admission.current()) throw Error("Account changed during radio search");
      for (const row of page.stations) radios.set(row.uuid, row);
      while (radios.size > 200) radios.delete(radios.keys().next().value!);
      const result = applicationPage(page.stations.map(describeStation), 0, command.limit ?? 20),
        offset = command.offset ?? 0;
      return {
        ...result,
        offset,
        total: null,
        next_offset: page.more || result.next_offset !== null ? offset + result.items.length : null,
      };
    }
    if (command.operation === "play") {
      const row = command.uuid
        ? (radios.get(command.uuid) ??
          (library.radio.station()?.uuid === command.uuid ? library.radio.station() : undefined))
        : undefined;
      if (!row) throw Error("Search the radio directory and choose an exact returned UUID first");
      await library.radio.start(row);
    } else if (command.operation === "pause") library.radio.pause();
    else if (command.operation === "resume") await library.radio.resume();
    else library.radio.stop();
    if (library.radio.error()) throw Error(library.radio.error());
    return {
      kind: "radio",
      status: library.radio.status(),
      station: describeStation(library.radio.station()),
    };
  });
  controls.register("podcast", async (command, admission) => {
    if (!library.parental.podcastsAllowed())
      throw Error("Podcasts are unavailable for this account");
    if (command.operation === "status")
      return {
        kind: "podcast",
        status: library.podcast.status(),
        title: library.podcast.episode()?.title,
        error: library.podcast.error(),
      };
    if (command.operation === "subscriptions" && !library.podcastSubscriptions.ready())
      throw Error("Podcast subscriptions are not ready; inspect the account and retry");
    if (command.operation === "subscriptions")
      return applicationPage(
        library.podcastSubscriptions
          .feeds()
          .map((feed) => ({ feed: feed.url, title: feed.title, author: feed.author })),
        command.offset ?? 0,
        command.limit ?? 20,
      );
    if (command.operation === "episodes" || command.operation === "play") {
      if (!command.feed) throw Error("Supply the exact podcast feed URL");
      const url = podcastUrl(command.feed);
      if (!library.parental.podcastAllowed(url))
        throw Error("This podcast is unavailable for this account");
      const feed = parsePodcastFeed(await readPodcastFeed(url), url);
      if (!admission.current()) throw Error("Account changed during podcast lookup");
      if (command.operation === "episodes")
        return applicationPage(
          feed.episodes.map((episode) => ({
            id: episode.id,
            title: episode.title,
            date: episode.date,
            duration: episode.duration,
          })),
          command.offset ?? 0,
          command.limit ?? 20,
        );
      const episode = command.episode
        ? feed.episodes.find((row) => row.id === command.episode)
        : feed.episodes[0];
      if (!episode) throw Error("No exact episode was found in this feed");
      await library.podcast.start(feed, episode);
    } else if (command.operation === "pause") library.podcast.pause();
    else if (command.operation === "resume") await library.podcast.resume();
    else library.podcast.stop();
    if (library.podcast.error()) throw Error(library.podcast.error());
    return {
      kind: "podcast",
      status: library.podcast.status(),
      title: library.podcast.episode()?.title,
    };
  });
  controls.register("mtv", async (command, admission) => {
    if (admission.owner.account.parental_enabled || library.parental.status()?.policy.enabled)
      throw Error("MTV is unavailable for this account");
    const session = library.mtv;
    if (command.operation === "status")
      return {
        kind: "mtv",
        active: session.active(),
        paused: session.paused(),
        channel: session.channel(),
        year: session.year() ?? null,
        media: session.media(),
        error: session.error(),
      };
    if (command.operation === "catalogue" || command.operation === "select") {
      const catalogue = await readMtvCatalog(AbortSignal.timeout(12000));
      if (!admission.current()) throw Error("Account changed during MTV lookup");
      if (command.operation === "catalogue")
        return { channels: catalogue.channels, years: catalogue.years };
      const channel = command.channel ?? session.channel(),
        year =
          command.year === 0
            ? undefined
            : (command.year ?? (command.channel ? undefined : session.year()));
      if (
        !catalogue.channels.some((row) => row.value === channel) ||
        (year !== undefined && !catalogue.years.includes(year))
      )
        throw Error("Select an exact channel/year returned by the MTV catalogue");
      await session.start(() => session.selectProgramme(channel, year));
    } else if (command.operation === "volume") {
      if (command.value == null) throw Error("Supply MTV volume between 0 and 1");
      session.setVolume(command.value);
    } else if (command.operation === "seek") {
      if (command.position_ms == null) throw Error("Supply MTV position in milliseconds");
      session.seek(command.position_ms);
    } else if (command.operation === "play") await session.start();
    else if (command.operation === "pause") await session.pauseForHandoff(admission.current);
    else session.stop();
    if (session.error()) throw Error(session.error());
    if (command.operation === "play" || command.operation === "select")
      await controls.execute({ type: "navigate", route: "#/mtv" }, admission);
    return {
      kind: "mtv",
      active: session.active(),
      paused: session.paused(),
      channel: session.channel(),
      year: session.year() ?? null,
    };
  });
  controls.register("television", async (command, admission) => {
    const share = library.presentation;
    if (command.operation === "status")
      return {
        protocol: share.kind(),
        status: share.status(),
        content: share.content(),
        device: describeDevice(share.selected()),
        error: share.error(),
      };
    if (command.operation === "discover") {
      await share.discover(command.protocol);
      if (share.error()) throw Error(share.error());
      return applicationPage(share.devices().map(describeDevice));
    }
    if (command.operation === "inspect") {
      if (command.protocol !== "chromecast")
        throw Error("Only Chromecast has a certificate inspection step");
      const selected = share.devices().find((row) => row.endpoint === command.device);
      if (!selected) throw Error("Discover devices and choose an exact returned endpoint first");
      await share.select(selected);
      if (share.error()) throw Error(share.error());
      return {
        device: describeDevice(share.selected()),
        fingerprint: share.pin(),
        recognized: share.trusted(),
      };
    }
    if (command.operation === "start") {
      if (share.active() || share.busy()) throw Error("A television operation is already active");
      if (command.protocol === "chromecast") {
        if (
          !command.recognized ||
          !command.device ||
          command.device !== share.selected()?.endpoint ||
          !share.pin()
        )
          throw Error("Inspect and explicitly recognize the selected Chromecast before sharing");
        share.setTrusted(true);
      } else if (share.kind() !== "airplay" || !share.paired())
        throw Error("Select and pair an AirPlay receiver in Phémios before sharing");
      if (!admission.current()) throw Error("Account changed before television sharing");
      await share.begin(
        command.protocol,
        () => {},
        command.replace ?? false,
        undefined,
        command.content ?? "video",
      );
    } else if (command.operation === "stop") {
      if (share.active() && share.kind() !== command.protocol)
        throw Error("Another television protocol is active");
      await share.stop();
    }
    if (share.error()) throw Error(share.error());
    return {
      protocol: share.kind(),
      status: share.status(),
      content: share.content(),
      device: describeDevice(share.selected()),
    };
  });
}

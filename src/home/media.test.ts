import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import { createHomeMedia } from "./media";
import { radioBrowseSession } from "../radio/browse-session";
import type { useLibrary } from "../library/context";
vi.mock("../platform/desktop", () => ({ readPodcastFeed: vi.fn(), radioImage: vi.fn() }));
it("opens and plays the retained radio bookmark only while its Home owner remains current", () => {
  createRoot((dispose) => {
    try {
      const station = {
        uuid: "12345678-1234-1234-1234-123456789012",
        name: "Radio Horizons",
        country: "France",
        tags: "jazz",
        codec: "FLAC",
        bitrate: 800,
      };
      const start = vi.fn(),
        navigate = vi.fn();
      let current = true;
      const library = {
        albums: () => [],
        artists: () => [],
        publicSnapshot: () => undefined,
        source: () => "local",
        session: () => undefined,
        podcastSubscriptions: { feeds: () => [] },
        radioListenLater: { stations: () => [station] },
        radio: { start },
      } as unknown as ReturnType<typeof useLibrary>;
      const media = createHomeMedia(library, () => current, undefined, navigate);
      const item = { id: station.uuid, title: station.name, kind: "radio" as const };
      media.open(item);
      expect(navigate).toHaveBeenCalledWith("#/radio");
      expect(radioBrowseSession.takeInspection()).toEqual(station);
      media.play(item);
      expect(start).toHaveBeenCalledExactlyOnceWith(station);
      media.play({ ...item, playable: false });
      current = false;
      media.open(item);
      media.play(item);
      expect(start).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(radioBrowseSession.takeInspection()).toBeUndefined();
    } finally {
      radioBrowseSession.takeInspection();
      dispose();
    }
  });
});

it("plays the newest subscribed episode and opens the exact feed while retiring replaced Home owners", () => {
  createRoot((dispose) => {
    try {
      const episode = (id: string, date: string) => ({
        id,
        date,
        title: id,
        url: "https://example.org/audio.mp3",
        duration: null,
        summary: "",
      });
      const feed = {
        url: "https://example.org/feed.xml",
        title: "My show",
        author: "",
        episodes: [episode("old", "2024-01-01"), episode("new", "2025-01-01")],
      };
      const start = vi.fn(),
        navigate = vi.fn();
      let current = true;
      const library = {
        albums: () => [],
        artists: () => [],
        publicSnapshot: () => undefined,
        source: () => "local",
        session: () => undefined,
        podcastSubscriptions: { feeds: () => [feed] },
        podcast: { start },
      } as unknown as ReturnType<typeof useLibrary>;
      const media = createHomeMedia(library, () => current, undefined, navigate),
        item = { id: feed.url, feedUrl: feed.url, title: feed.title, kind: "podcast" as const };
      media.open(item);
      expect(navigate).toHaveBeenCalledWith(`#/podcasts?feed=${encodeURIComponent(feed.url)}`);
      media.play(item);
      expect(start).toHaveBeenCalledWith(feed, feed.episodes[1]);
      current = false;
      media.play(item);
      expect(start).toHaveBeenCalledTimes(1);
    } finally {
      dispose();
    }
  });
});

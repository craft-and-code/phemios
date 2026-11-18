import { createRoot } from "solid-js";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { useLibrary } from "../library/context";
import { createNavigation } from "../navigation/history";
import { navigationTestHost } from "../navigation/history-test-host";
import { createHomeMedia } from "./media";

beforeEach(() => vi.stubGlobal("window", { location: { hash: "#/home" } }));
afterEach(() => vi.unstubAllGlobals());

it.each(["local", "server"] as const)(
  "returns from each Home catalogue item to Home and its position on %s",
  (source) => {
    for (const kind of ["album", "artist", "track"] as const)
      createRoot((dispose) => {
        try {
          const view = navigationTestHost("#/home");
          const navigation = createNavigation(view.host, () => "Accueil");
          const library = {
            albums: () => [],
            artists: () => [],
            source: () => source,
            session: () => undefined,
            publicSnapshot: () => undefined,
            podcastSubscriptions: { feeds: () => [] },
          } as unknown as ReturnType<typeof useLibrary>;
          const media = createHomeMedia(library, () => true, undefined, navigation.navigate);
          const reference = `${kind === "album" ? "release" : kind}:@phemios/${source}/fixture`;
          view.setTop(480);
          media.open({ id: reference, kind, title: "Horizons" });
          expect(navigation.route()).toEqual({ kind, reference });
          expect(navigation.backLink()).toEqual({ href: "#/home", label: "Accueil" });
          navigation.goBack();
          expect(navigation.route()).toEqual({ kind: "section", section: "home" });
          expect(view.top()).toBe(480);
        } finally {
          dispose();
        }
      });
  },
);

import { createRoot } from "solid-js";
import { it, expect } from "vitest";
import { createNavigation, type NavigationHost } from "./history";
import { navigationTestHost } from "./history-test-host";
import { collectionHref } from "./collection-menu";
import { article } from "../encyclopedia/wikipedia.test-fixtures";
it("returns through actual origin pages and restores their scroll positions", () => {
  createRoot((dispose) => {
    const entries = [{ hash: "#/genres", state: {} as unknown }];
    let index = 0,
      top = 480,
      listener = () => {};
    const host: NavigationHost = {
      current: () => entries[index]!,
      push: (hash, state) => {
        entries.splice(index + 1);
        entries.push({ hash, state });
        index++;
      },
      replace: (state) => {
        entries[index]!.state = state;
      },
      back: () => {
        index--;
        listener();
      },
      top: () => top,
      restore: (value) => {
        top = value;
      },
      defer: (fn) => fn(),
      listen: (fn) => {
        listener = fn;
        return () => {
          listener = () => {};
        };
      },
    };
    const nav = createNavigation(host, (hash) => (hash.includes("artist/") ? "Nacre" : "Genres"));
    nav.navigate("#/artist/artist%3Anacre");
    expect(nav.backLink()).toEqual({ href: "#/genres", label: "Genres" });
    expect(top).toBe(0);
    top = 200;
    nav.navigate("#/album/release%3Aone");
    expect(nav.backLink()?.label).toBe("Nacre");
    nav.goBack();
    expect(nav.route()).toEqual({ kind: "artist", reference: "artist:nacre" });
    expect(top).toBe(200);
    nav.goBack();
    expect(nav.route()).toEqual({ kind: "section", section: "genres" });
    expect(top).toBe(480);
    dispose();
  });
});
it.each(["artist", "label"])(
  "returns from a credited artist to the %s biography and its reading position",
  (kind) => {
    createRoot((dispose) => {
      try {
        const reference = `${kind}:first`;
        const { host, top, setTop } = navigationTestHost(
          `#/${kind}/${encodeURIComponent(reference)}`,
        );
        const nav = createNavigation(host, () => "First");
        const origin = nav.route();
        const reading = { article, source: reference + "\0https://fr.wikipedia.org/wiki/First" };
        nav.retainBiography(reading);
        expect(nav.route()).toBe(origin);
        setTop(1840);
        nav.navigate("#/artist/artist%3Asecond");
        expect(nav.retainedBiography()).toBeUndefined();
        nav.goBack();
        expect(nav.retainedBiography()).toBe(reading);
        expect(top()).toBe(1840);
        nav.retainBiography(undefined);
        expect(nav.retainedBiography()).toBeUndefined();
      } finally {
        dispose();
      }
    });
  },
);

it("returns from a catalogue link to the exact encyclopedia article and scroll position", () =>
  createRoot((dispose) => {
    try {
      const { host, setTop, top } = navigationTestHost("#/encyclopedia");
      const nav = createNavigation(host, () => "Encyclopedia");
      const reading = { article, source: "local" };
      nav.retainBiography(reading);
      setTop(730);
      nav.navigate("#/genres", { fromBiography: true, resetScroll: true });
      expect(nav.retainedBiography()).toBeUndefined();
      expect(nav.backLink()?.label).toBe("Encyclopedia");
      nav.goBack();
      expect(nav.retainedBiography()).toBe(reading);
      expect(top()).toBe(730);
    } finally {
      dispose();
    }
  }));

it("keeps the return destination and reading position of each successive biography link", () =>
  createRoot((dispose) => {
    try {
      const label = "#/label/label%3Afirst";
      const artist = "#/artist/artist%3Asecond";
      const linkedArtist = "#/artist/artist%3Athird";
      const { host, top, setTop } = navigationTestHost(label);
      const nav = createNavigation(host, (hash) => (hash === label ? "Label" : "Artist"));
      const labelReading = { article, source: "label:first" };
      const artistReading = { article, source: "artist:second" };

      nav.retainBiography(labelReading);
      setTop(1840);
      nav.navigate(artist, { fromBiography: true });
      nav.retainBiography(artistReading);
      setTop(3680);
      nav.navigate(linkedArtist, { fromBiography: true });

      expect(nav.backLink()).toEqual({ href: artist, label: "Artist", fromBiography: true });
      nav.goBack();
      expect(nav.retainedBiography()).toBe(artistReading);
      expect(top()).toBe(3680);
      expect(nav.backLink()).toEqual({ href: label, label: "Label", fromBiography: true });
      nav.goBack();
      expect(nav.retainedBiography()).toBe(labelReading);
      expect(top()).toBe(1840);
    } finally {
      dispose();
    }
  }));

it.each([
  ["#/genres", "#/artist/artist%3Afirst"],
  ["#/albums", "#/label/label%3Afirst"],
])("returns from %s to the biography that applied its filter", (destination, origin) =>
  createRoot((dispose) => {
    try {
      const { host, top, setTop } = navigationTestHost(origin);
      const nav = createNavigation(host, () => "Biography subject");
      const reading = { article, source: origin };
      nav.retainBiography(reading);
      setTop(1840);

      nav.navigate(destination, { resetScroll: true, fromBiography: true });
      expect(top()).toBe(0);
      expect(nav.backLink()).toEqual({
        href: origin,
        label: "Biography subject",
        fromBiography: true,
      });
      nav.goBack();
      expect(nav.retainedBiography()).toBe(reading);
      expect(top()).toBe(1840);

      nav.navigate(destination);
      expect(nav.backLink()).toBeUndefined();
    } finally {
      dispose();
    }
  }),
);

it("returns from an album to the opened collection and its scroll position", () =>
  createRoot((dispose) => {
    const { host, top, setTop } = navigationTestHost("#/collections");
    const nav = createNavigation(host, () => "Collections");
    const id = "collection-" + "a".repeat(64);
    const destination = collectionHref(id, "local");

    setTop(120);
    nav.navigate(destination);
    setTop(480);
    nav.navigate("#/album/release%3Afixture");
    expect(nav.backLink()).toEqual({ href: destination, label: "Collections" });
    nav.goBack();
    expect(nav.route()).toEqual({
      kind: "section",
      section: "collections",
      targetCollection: id,
      targetSource: "local",
    });
    expect(top()).toBe(480);
    nav.goBack();
    expect(nav.route()).toEqual({ kind: "section", section: "collections" });
    expect(top()).toBe(120);
    dispose();
  }));

it("uses safe catalog fallbacks for deep links and refuses external navigation", () => {
  createRoot((dispose) => {
    const host: NavigationHost = {
      current: () => ({
        hash: "#/album/release%3Aone",
        state: {
          phemiosNavigation: {
            version: 1,
            hash: "#/album/release%3Aone",
            top: -4,
            origin: { href: "javascript:alert(1)", label: "Bad" },
          },
        },
      }),
      push: () => {},
      replace: () => {},
      back: () => {},
      top: () => 0,
      restore: () => {},
      defer: (fn) => fn(),
      listen: () => () => {},
    };
    const nav = createNavigation(host, () => "Catalog");
    expect(nav.backLink()).toEqual({ href: "#/albums", label: "Tous les albums" });
    expect(nav.navigate("https://example.org")).toBe(false);
    dispose();
  });
});

it("returns from a Relations detail to its actual origin and restores the previous scroll", () => {
  createRoot((dispose) => {
    const host = navigationTestHost("#/search?q=alex");
    const nav = createNavigation(host.host, () => "Recherche");
    host.setTop(140);
    nav.navigate("#/relations?ref=artist%3Aalex");
    expect(nav.backLink()).toEqual({ href: "#/search?q=alex", label: "Recherche" });
    nav.goBack();
    expect(nav.route()).toEqual({ kind: "section", section: "search", query: "alex" });
    expect(host.top()).toBe(140);
    dispose();
  });
});
it("offers the Relations starting points when a detail was opened directly", () => {
  createRoot((dispose) => {
    const host = navigationTestHost("#/relations?ref=artist%3Aalex");
    const nav = createNavigation(host.host, () => "Relations");
    expect(nav.backLink()).toEqual({ href: "#/relations", label: "Relations" });
    nav.goBack();
    expect(nav.route()).toEqual({ kind: "section", section: "relations" });
    dispose();
  });
});

it("returns from a track to its exact Relations card, rather than the Relations start page", () => {
  createRoot((dispose) => {
    const card = "#/relations?ref=track%3Asupernaut";
    const host = navigationTestHost(card);
    const nav = createNavigation(host.host, () => "Relations");
    host.setTop(180);
    nav.navigate("#/track/track%3Asupernaut");
    expect(nav.backLink()).toEqual({ href: card, label: "Relations" });
    nav.goBack();
    expect(nav.route()).toEqual({
      kind: "section",
      section: "relations",
      relationReference: "track:supernaut",
    });
    expect(host.top()).toBe(180);
    dispose();
  });
});

it("keeps a catalogue jump through sidebar navigation, Back and an interrupted return", () =>
  createRoot((dispose) => {
    try {
      const { host, flush, setTop } = navigationTestHost("#/composers", true);
      let restoring = false;
      host.prepareRestore = (waiting) => (restoring = waiting);
      host.restoring = () => restoring;
      const nav = createNavigation(host, () => "Catalogue");
      const position = { key: "composers", offset: 0, letter: "V", reference: "release:violet" };
      const unbind = nav.bindCatalogueViewport({ capture: () => position, align: () => true });
      setTop(240);
      nav.navigate("#/compilations");
      unbind();
      flush();

      nav.navigate("#/composers");
      expect(nav.retainedCatalogue()).toBe(position);
      expect(restoring).toBe(true);
      setTop(0);
      nav.navigate("#/albums");
      flush();
      nav.goBack();
      expect(nav.retainedCatalogue()).toBe(position);
      expect(restoring).toBe(true);

      nav.navigate("#/composers", { resetScroll: true });
      expect(nav.retainedCatalogue()).toBeUndefined();
      expect(restoring).toBe(false);
    } finally {
      dispose();
    }
  }));

it("switches album editions without losing the artist and its reading position", () =>
  createRoot((dispose) => {
    try {
      const { host, top, setTop } = navigationTestHost("#/artist/artist%3Anacre");
      const nav = createNavigation(host, () => "Nacre");
      setTop(640);
      nav.navigate("#/album/release%3Afirst");
      nav.navigate("#/album/release%3Asecond", { replace: true, resetScroll: true });
      expect(nav.route()).toEqual({ kind: "album", reference: "release:second" });
      expect(nav.backLink()?.href).toBe("#/artist/artist%3Anacre");
      nav.goBack();
      expect(nav.route()).toEqual({ kind: "artist", reference: "artist:nacre" });
      expect(top()).toBe(640);
    } finally {
      dispose();
    }
  }));

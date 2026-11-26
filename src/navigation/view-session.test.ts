import { createRoot, createComputed } from "solid-js";
import { expect, it } from "vitest";
import { createViewSession } from "./view-session";
import { diagnosticOwner } from "../library/diagnostic-read-test-fixtures";

it("retains label album sorting and direction after a page owner is disposed and remounted", () => {
  createRoot((disposeApp) => {
    try {
      const session = createViewSession();
      createRoot((disposePage) => {
        const [, sort] = session.control("labelsSort"),
          [, descending] = session.control("labelsDescending");
        sort("albums");
        descending(true);
        disposePage();
      });
      createRoot((disposePage) => {
        expect(session.control("labelsSort")[0]()).toBe("albums");
        expect(session.control("labelsDescending")[0]()).toBe(true);
        disposePage();
      });
    } finally {
      disposeApp();
    }
  });
});

it("keeps each view's icons independent and notifies active consumers of functional updates", () => {
  createRoot((dispose) => {
    try {
      const session = createViewSession(),
        [favourites, setFavourites] = session.control("favouritesCompact"),
        [tags] = session.control("tagsCompact");
      const observed: boolean[] = [];
      createComputed(() => observed.push(favourites()));
      setFavourites((value) => !value);
      expect(session.control("favouritesCompact")[0]()).toBe(true);
      expect(tags()).toBe(false);
      expect(observed).toEqual([false, true]);
      session.control("catalogReverse")[1]({ albums: true });
      expect(session.control("catalogReverse")[0]().albums).toBe(true);
      expect(session.control("catalogReverse")[0]().compilations).toBeUndefined();
    } finally {
      dispose();
    }
  });
});

it("starts a new App with defaults, without sharing mutable state between sessions", () => {
  const previous = createViewSession();
  previous.control("labelsSort")[1]("albums");
  previous.control("labelsDescending")[1](true);
  previous.control("collectionsReverse")[1](true);
  previous.control("analysisSort")[1]({ column: "missing", direction: "desc" });
  const next = createViewSession();
  expect(next.control("labelsSort")[0]()).toBe("name");
  expect(next.control("labelsDescending")[0]()).toBe(false);
  expect(next.control("collectionsReverse")[0]()).toBe(false);
  expect(next.control("analysisSort")[0]()).toEqual({ column: "title", direction: "asc" });
});

it("retains the selected rating entity type without changing the saved star range", () => {
  const session = createViewSession();
  session.control("ratedMinimum")[1](3);
  session.control("ratedKind")[1]("tracks");
  expect(session.control("ratedKind")[0]()).toBe("tracks");
  expect(session.control("ratedMinimum")[0]()).toBe(3);
  expect(session.control("ratedMaximum")[0]()).toBe(5);
  expect(createViewSession().control("ratedKind")[0]()).toBe("all");
});

it("keeps favourites and rating type filters independent", () => {
  const session = createViewSession();
  expect(session.control("favouritesKind")[0]()).toBe("all");
  session.control("favouritesKind")[1]("artists");
  session.control("ratedKind")[1]("tracks");
  expect(session.control("favouritesKind")[0]()).toBe("artists");
  expect(session.control("ratedKind")[0]()).toBe("tracks");
  expect(createViewSession().control("favouritesKind")[0]()).toBe("all");
});

it("retains the collection display and selected edition by collection, source and session", () => {
  const session = createViewSession();
  const owner = diagnosticOwner("server");
  const first = session.collectionDisplay(owner, "local", "collection-a", false);
  const albums = [
    { reference: "album-b", title: "B" },
    { reference: "album-a", title: "A" },
  ];
  first.setPresentation("cover-flow");
  first.setReverse(true);
  first.position.restore(albums, true);
  first.position.select("album-a");

  const reopened = session.collectionDisplay(owner, "local", "collection-a", true);
  expect(reopened.presentation()).toBe("cover-flow");
  expect(reopened.reverse()).toBe(true);
  expect(reopened.position.restore(albums, reopened.reverse())).toBe("album-a");
  expect(reopened.position.restore(albums.slice(0, 1), reopened.reverse())).toBe("album-b");
  expect(session.collectionDisplay(owner, "local", "collection-b", true).presentation()).toBe(
    "list",
  );
  expect(session.collectionDisplay(owner, "server", "collection-a", false).presentation()).toBe(
    "grid",
  );
  expect(
    session
      .collectionDisplay(diagnosticOwner("server"), "local", "collection-a", false)
      .presentation(),
  ).toBe("grid");
});

it("shares scene orientation across views without publishing unrelated display controls", () => {
  createRoot((dispose) => {
    const session = createViewSession();
    let updates = 0;
    createComputed(() => {
      session.control("labelsSort")[0]();
      updates++;
    });
    const [readMac, rotate] = session.playbackOrbit;
    const [readTV] = session.playbackOrbit;
    rotate([0.6, -0.3]);
    expect(readMac()).toEqual([0.6, -0.3]);
    expect(readTV()).toBe(readMac());
    expect(updates).toBe(1);
    expect(createViewSession().playbackOrbit[0]()).toEqual([0, 0]);
    dispose();
  });
});

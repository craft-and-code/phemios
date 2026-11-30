import { describe, expect, it } from "vitest";
import { createSignal, createRoot } from "solid-js";
import { createPickerAdditions } from "./picker-additions";
describe("picker additions", () => {
  it("retains successful choices and permits adding removed target files again", () =>
    createRoot((dispose) => {
      const [target, setTarget] = createSignal<readonly string[]>(["track:one", "track:two"]);
      const added = createPickerAdditions(target);
      added.record("album", target());
      added.record("one", ["track:one"]);
      expect(added.includes("album")).toBe(true);
      expect(added.includes("other-key", "track:two")).toBe(true);
      setTarget(["track:two"]);
      expect(added.includes("one", "track:one")).toBe(false);
      expect(added.includes("album")).toBe(false);
      setTarget([]);
      expect(added.includes("album")).toBe(false);
      added.clear();
      setTarget(["track:one"]);
      expect(added.includes("album")).toBe(false);
      dispose();
    }));
  it("keeps separate completed choices without a live target and retires removed members", () =>
    createRoot((dispose) => {
      const added = createPickerAdditions();
      added.record("album", ["one", "two"]);
      added.record("artist", ["three"]);
      added.remove(["one"]);
      expect(added.includes("album")).toBe(false);
      added.remove(["two"]);
      expect(added.includes("album")).toBe(false);
      expect(added.includes("artist")).toBe(true);
      added.clear();
      expect(added.includes("artist")).toBe(false);
      dispose();
    }));
});

it("covers a one-album artist and its tracks across picker categories, then releases removed tracks", () =>
  createRoot((dispose) => {
    const album = {
      reference: "release:only",
      artist: "artist:solo",
      title: "Only Album",
      year: 2001,
      compilation: false,
      tags: [],
      trackCount: 2,
    };
    const rows = ["one", "two"].map((id) => ({
      reference: `track:${id}`,
      title: id,
      artist: "Solo",
      album,
      number: 1,
      albumTotal: 2,
    }));
    const [target, setTarget] = createSignal<readonly string[]>(rows.map((row) => row.reference));
    const added = createPickerAdditions(target, () => [
      {
        reference: "artist:solo",
        name: "Solo",
        genre: "",
        country: null,
        biography: "",
        artwork: false,
        principalReleaseCount: 1,
      },
    ]);
    added.record(album.reference, target(), rows);
    expect(added.includes("other-key", "artist:solo")).toBe(true);
    expect(added.includes("other-key", "artist:solo", 2)).toBe(false);
    expect(added.includes("other-key", "track:one")).toBe(true);
    expect(added.includes("other-key", "release:only")).toBe(true);
    expect(added.includes("other-key", "artist:@phemios/server/solo", 1)).toBe(false);
    setTarget(["track:one"]);
    expect(added.includes(album.reference, album.reference)).toBe(false);
    expect(added.includes("other-key", "artist:solo")).toBe(false);
    expect(added.includes("other-key", "track:two")).toBe(false);
    dispose();
  }));

it("does not infer a complete discography from a partial catalogue or incomplete album", () =>
  createRoot((dispose) => {
    const album = {
      reference: "release:first",
      artist: "artist:two",
      title: "First",
      year: 2001,
      compilation: false,
      tags: [],
      trackCount: 2,
    };
    const [target] = createSignal<readonly string[]>(["track:first"]);
    const added = createPickerAdditions(target);
    added.record("partial", target(), [
      { reference: "track:first", title: "First", artist: "Two", album, number: 1, albumTotal: 2 },
    ]);
    expect(added.includes("artist", "artist:two", 1)).toBe(false);
    expect(added.includes("release", album.reference)).toBe(false);
    dispose();
  }));

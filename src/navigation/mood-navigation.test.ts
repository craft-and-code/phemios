import { createRoot, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { createNavigation } from "./history";
import { navigationTestHost } from "./history-test-host";
import { moodHref } from "./mood-route";
import { parseRoute } from "./routes";

it("round-trips an opaque atmosphere ID and rejects invalid paging", () => {
  for (const id of ["@aede/audio/slow", "custom:Après la pluie & ailleurs"]) {
    expect(parseRoute(moodHref(id, 50))).toEqual({
      kind: "section",
      section: "moods",
      moodLocation: { id, offset: 50 },
    });
  }
  for (const query of [
    "mood=",
    "mood=energy&mood=focus",
    "mood=energy&offset=1",
    "mood=energy&offset=9007199254741000",
    "offset=50",
    "empty=1&mood=energy",
  ]) {
    expect(parseRoute(`#/moods?${query}`)).toEqual({ kind: "not-found" });
  }
});

it("returns from a track to the exact atmosphere window, then to the expanded directory", () => {
  createRoot((dispose) => {
    const state = navigationTestHost("#/moods?empty=1");
    const navigation = createNavigation(state.host, (hash) =>
      hash === "#/moods?empty=1" ? "Ambiances" : "Énergie",
    );
    state.setTop(144);
    navigation.navigate(moodHref("energy"), { resetScroll: true });
    navigation.navigate(moodHref("energy", 50), { replace: true, resetScroll: true });
    state.setTop(850);
    navigation.navigate("#/track/track%3Afixture-75");

    expect(navigation.backLink()).toEqual({ href: moodHref("energy", 50), label: "Énergie" });
    navigation.goBack();
    expect(navigation.route()).toEqual(parseRoute(moodHref("energy", 50)));
    expect(navigation.returnedMoodTrack()).toBe("track:fixture-75");
    expect(state.top()).toBe(850);
    navigation.goBack();
    expect(navigation.route()).toEqual(parseRoute("#/moods?empty=1"));
    expect(navigation.returnedMoodTrack()).toBeUndefined();
    expect(state.top()).toBe(144);
    dispose();
  });
});

it("keeps the scrolled directory in place when showing and hiding empty moods", () => {
  createRoot((dispose) => {
    const state = navigationTestHost("#/moods");
    const navigation = createNavigation(state.host, () => "Ambiances");
    state.setTop(850);
    navigation.navigate("#/moods?empty=1", { replace: true, preserveScroll: true });
    expect(state.top()).toBe(850);
    state.setTop(640);
    navigation.navigate("#/moods", { replace: true, preserveScroll: true });
    expect(state.top()).toBe(640);
    dispose();
  });
});

it("returns to the directory when a detail was opened directly", () => {
  createRoot((dispose) => {
    const state = navigationTestHost(moodHref("energy", 50));
    const navigation = createNavigation(state.host, () => "Ambiances");
    navigation.goBack();
    expect(state.host.current().hash).toBe("#/moods");
    dispose();
  });
});

it("retires the former owner's mood window on history traversal", () => {
  const [owner, setOwner] = createSignal("first");
  const state = navigationTestHost("#/moods");
  const [navigation, dispose] = createRoot(
    (cleanup) => [createNavigation(state.host, () => "Ambiances", owner), cleanup] as const,
  );
  navigation.navigate(moodHref("custom:private", 50));
  state.setTop(850);
  navigation.navigate("#/track/track%3Afixture-75");
  setOwner("second");
  state.host.back();
  expect(state.host.current().hash).toBe("#/moods");
  expect(navigation.returnedMoodTrack()).toBeUndefined();
  expect(state.top()).toBe(0);
  dispose();
});

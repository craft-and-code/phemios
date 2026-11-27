import { createRoot, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { createLoginViews } from "./view-session";
import { createNavigation } from "./history";
import { navigationTestHost } from "./history-test-host";
import { diagnosticOwner } from "../library/diagnostic-read-test-fixtures";

it("starts fresh views for each login but preserves switching between already connected sources", () => {
  const local = diagnosticOwner("local"),
    remote = diagnosticOwner("server");
  const state = createRoot((dispose) => {
    const [session, setSession] = createSignal<typeof local>();
    return { dispose, setSession, lifetime: createLoginViews(session) };
  });
  const initial = state.lifetime();
  state.setSession(local);
  const first = state.lifetime();
  expect(first).not.toBe(initial);
  expect(first.fresh).toBe(true);
  state.setSession(remote);
  expect(state.lifetime()).not.toBe(first);
  const second = state.lifetime();
  state.setSession(local);
  expect(state.lifetime()).toBe(second);
  state.setSession(undefined);
  expect(state.lifetime()).toBe(second);
  state.setSession({ ...local });
  expect(state.lifetime()).not.toBe(second);
  state.dispose();
});

it.each([false, true])(
  "retires previous views and in-flight Back on a login reset (deferred=%s)",
  (deferred) => {
    createRoot((dispose) => {
      const view = navigationTestHost("#/artists", deferred, deferred);
      const navigation = createNavigation(view.host, () => "Catalogue");
      view.setTop(400);
      navigation.navigate("#/albums");
      navigation.navigate("#/album/release%3Aexample");
      if (deferred) navigation.goBack();
      navigation.reset();
      view.flushBack();
      view.flush();
      expect(navigation.route()).toEqual({ kind: "section", section: "home" });
      expect(navigation.backLink()).toBeUndefined();
      expect(navigation.retainedBiography()).toBeUndefined();
      expect(navigation.retainedCatalogue()).toBeUndefined();
      expect(view.top()).toBe(0);
      view.host.back();
      view.flushBack();
      expect(navigation.route()).toEqual({ kind: "section", section: "home" });
      navigation.navigate("#/albums");
      view.flush();
      expect(view.top()).toBe(0);
      navigation.goBack();
      view.flushBack();
      expect(navigation.route()).toEqual({ kind: "section", section: "home" });
      dispose();
    });
  },
);

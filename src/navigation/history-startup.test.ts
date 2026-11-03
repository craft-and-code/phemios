import { createRoot } from "solid-js";
import { expect, it } from "vitest";
import { createNavigation } from "./history";
import { navigationTestHost } from "./history-test-host";

it.each(["", "#/", "#/home"])(
  "opens Home for startup %s and restores it through real history",
  (hash) => {
    createRoot((dispose) => {
      const view = navigationTestHost(hash);
      const nav = createNavigation(view.host, () => "Accueil");
      expect(nav.route()).toEqual({ kind: "section", section: "home" });
      nav.navigate("#/album/release%3Aexample");
      nav.goBack();
      expect(nav.route()).toEqual({ kind: "section", section: "home" });
      dispose();
    });
  },
);

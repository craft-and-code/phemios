import { createEffect, createRoot, createSignal } from "solid-js";
import { afterEach, expect, it } from "vitest";
import { changeLanguage, type Language } from "../i18n";
import { createNavigation } from "./history";
import { navigationTestHost } from "./history-test-host";
import { menuLabel, readMenuPreferences, type MenuPreferences } from "./menu-preferences";
import { collectionMenuHref } from "./collection-menu";
import { navigationLabel, parseRoute, sections } from "./routes";

afterEach(() => changeLanguage("fr"));

it.each<Language>(["fr", "en"])(
  "labels startup and utility views through real navigation in %s",
  (language) => {
    changeLanguage(language);
    for (const [hash, french, english] of [
      ["", "Accueil", "Home"],
      ["#/", "Accueil", "Home"],
      ["#/home", "Accueil", "Home"],
      ["#/settings/services", "Paramètres", "Settings"],
      ["#/playback", "Lecture", "Playback"],
      ["#/search", "Recherche", "Search"],
      ["#/identify", "Identifier un morceau", "Identify a song"],
      ["#/advanced-search", "Recherche avancée", "Advanced search"],
      ["#/unknown", "Page introuvable", "Page not found"],
    ]) {
      createRoot((dispose) => {
        try {
          const preferences = readMenuPreferences({ getItem: () => null });
          const navigation = createNavigation(navigationTestHost(hash).host, (value) =>
            navigationLabel(
              parseRoute(value),
              (section, collection) => menuLabel(collection ?? section, preferences),
              () => undefined,
            ),
          );
          expect(navigation.label()).toBe(language === "fr" ? french : english);
          for (const section of sections) {
            navigation.navigate(`#/${section.id}`);
            expect(navigation.label()).toBe(menuLabel(section.id, preferences));
          }
        } finally {
          dispose();
        }
      });
    }
  },
);

it("updates the notification label with navigation, locale, custom names and account reset", () => {
  const collection = "collection:11111111-1111-4111-8111-111111111111" as const;
  let dispose!: () => void;
  const test = createRoot((cleanup) => {
    dispose = cleanup;
    const [preferences, setPreferences] = createSignal<MenuPreferences>({
      order: [...readMenuPreferences({ getItem: () => null }).order, collection],
      hidden: [],
      labels: { albums: "Mes disques" },
      collections: { [collection]: "Mon jazz" },
    });
    const [detail, setDetail] = createSignal("Album de démonstration");
    const navigation = createNavigation(navigationTestHost("").host, (value) =>
      navigationLabel(
        parseRoute(value),
        (section, shortcut) => menuLabel(shortcut ?? section, preferences()),
        () => detail(),
      ),
    );
    let title = "";
    createEffect(() => {
      title = navigation.label();
    });
    return { navigation, setPreferences, setDetail, title: () => title };
  });
  try {
    expect(test.title()).toBe("Accueil");
    test.navigation.navigate("#/albums");
    expect(test.title()).toBe("Mes disques");
    test.setPreferences((value) => ({ ...value, labels: { albums: "Nos albums" } }));
    expect(test.title()).toBe("Nos albums");
    test.navigation.navigate(collectionMenuHref(collection));
    expect(test.title()).toBe("Mon jazz");
    test.navigation.navigate("#/album/release%3Aexample");
    expect(test.title()).toBe("Album de démonstration");
    test.setDetail("Autre édition");
    expect(test.title()).toBe("Autre édition");
    test.navigation.navigate("#/playback");
    expect(test.title()).toBe("Lecture");
    changeLanguage("en");
    expect(test.title()).toBe("Playback");
    test.navigation.reset();
    expect(test.title()).toBe("Home");
  } finally {
    dispose();
  }
});

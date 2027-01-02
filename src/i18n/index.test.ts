import { afterEach, expect, it } from "vitest";
import { createComputed, createRoot } from "solid-js";
import { changeLanguage, countryName, locale, t, translate } from "./index";
import english from "./en.json";
import { readPreferences, defaultPreferences } from "../library/preferences";
import { fileSize } from "../library/detail-format";
import { bytesLabel, durationLabel } from "../library/statistics";

afterEach(() => changeLanguage("fr"));

it("switches existing reactive labels and measurements without recreating their owner", () => {
  createRoot((dispose) => {
    const values: string[] = [];
    createComputed(() =>
      values.push(`${t("Artistes")}/${countryName("GB", "Royaume-Uni")}/${fileSize(32_300_000)}`),
    );
    changeLanguage("en");
    expect(locale()).toBe("en");
    expect(t("Artistes")).toBe("Artists");
    expect(countryName("GB", "Royaume-Uni")).toBe("United Kingdom");
    expect(fileSize(32_300_000)).toBe("32.3 MB");
    expect(bytesLabel(1024 ** 2)).toBe("1 MiB");
    expect(durationLabel(86_400_000)).toBe("1 d 0 h 0 min");
    changeLanguage("fr");
    expect(countryName("GB", "Royaume-Uni")).toBe("Royaume-Uni");
    expect(fileSize(32_300_000)).toBe("32,3 Mo");
    expect(values).toEqual([
      "Artistes/Royaume-Uni/32,3 Mo",
      "Artists/United Kingdom/32.3 MB",
      "Artistes/Royaume-Uni/32,3 Mo",
    ]);
    dispose();
  });
});

it("restores a supported language alongside its saved theme", () => {
  const saved = { ...defaultPreferences, language: "en" };
  changeLanguage(readPreferences({ getItem: () => JSON.stringify(saved) }).language);
  expect(t("Paramètres")).toBe("Settings");
  expect(translate("fr", t("Paramètres"))).toBe("Paramètres");
  expect(translate("fr", "Tracks")).toBe("Pistes");
  expect(translate("en", "Piste")).toBe("Track");
  expect(translate("fr", "Title")).toBe("Titre");
  expect(translate("en", "Titre")).toBe("Title");
});

it("preserves exact inserted titles, notes and placeholders instead of translating user data", () => {
  const personal = "Artistes · Favoris · {1} · <b>Music</b>";
  expect(translate("en", "M3U téléchargé : {0}", personal)).toBe(`M3U downloaded: ${personal}`);
  expect(translate("fr", "M3U téléchargé : {0}", personal)).toBe(`M3U téléchargé : ${personal}`);
  expect(translate("en", "An unknown external service error")).toBe(
    "An unknown external service error",
  );
  expect(countryName(undefined, "An attributed place")).toBe("An attributed place");
});

it("preserves all translation parameters and covers each literal UI message", () => {
  const dictionary: Record<string, string> = english;
  const parameters = (s: string) => [...s.matchAll(/\{\d+\}/g)].map((m) => m[0]).sort();
  for (const [original, translated] of Object.entries(dictionary)) {
    expect(translated.trim(), original).not.toBe("");
    expect(parameters(translated), original).toEqual(parameters(original));
  }
  const sources = import.meta.glob<string>(
    ["../**/*.ts", "../**/*.tsx", "!../**/*.test.ts", "!../i18n/**"],
    { query: "?raw", import: "default", eager: true },
  );
  for (const [file, source] of Object.entries(sources))
    for (const match of source.matchAll(/\b(?:t|metric)\(\s*("(?:[^"\\]|\\.)*")/g)) {
      const message: string = JSON.parse(match[1]!);
      expect(Object.hasOwn(dictionary, message), `${file}: ${message}`).toBe(true);
    }
});

it("localizes shared PCM output refusals without confusing device format with the source file", () => {
  expect(translate("fr", "Unsupported output format.")).toBe(
    "Format de sortie audio non pris en charge par ce périphérique.",
  );
  expect(translate("fr", "The device does not support the requested PCM clock.")).toBe(
    "Le périphérique ne prend pas en charge la fréquence PCM demandée.",
  );
  expect(translate("en", "Format de sortie audio non pris en charge par ce périphérique.")).toBe(
    "Unsupported output format.",
  );
});

it("localizes the integer output-only refusal and a standalone closed queue", () => {
  const refusal =
    "La sortie PCM entière exige actuellement un DAC USB avec une seule sortie dédiée, sans entrée audio. Utilisez DSP ou Sans DSP avec cette interface.";
  expect(translate("fr", refusal)).toBe(refusal);
  expect(translate("en", refusal)).toBe(
    "Integer PCM currently requires a USB DAC with one dedicated output and no audio input. Use DSP or Without DSP with this interface.",
  );
  expect(translate("en", "La file PCM entière est fermée.")).toBe(
    "The integer PCM queue is closed.",
  );
});

it.each([
  ["Invalid crossfeed cutoff_hz.", "Fréquence de coupure du crossfeed invalide."],
  ["Invalid crossfeed feed_db.", "Atténuation du canal opposé du crossfeed invalide."],
  ["Invalid crossfeed direct_db.", "Atténuation directe du crossfeed invalide."],
  ["Invalid crossfeed delay_us.", "Délai vers l’oreille opposée du crossfeed invalide."],
  ["Invalid crossfeed slope.", "Pente de l’ombre acoustique du crossfeed invalide."],
])("localizes the shared crossfeed refusal %s", (message, translated) => {
  expect(translate("fr", message)).toBe(translated);
  expect(translate("en", translated)).toBe(message);
});

it("calls the generated time-frequency image a spectrogram in both languages", () => {
  const frequencyDistribution = Object.entries(english).filter((entry) =>
    entry.some((text) => /\b(?:spectres?|spectrum|spectra)\b/i.test(text)),
  );
  // Pink noise really is described by its spectrum; no image label belongs here.
  expect(frequencyDistribution).toHaveLength(1);
  expect(frequencyDistribution[0]![0]).toContain("spectre rose");
});

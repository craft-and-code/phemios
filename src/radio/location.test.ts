import { createRoot, createSignal } from "solid-js";
import type { Station } from "./directory";
import { followRadioCountry } from "./location";
import { expect, it } from "vitest";
import { systemRadioCountry, radioCountryPreference } from "./location";
it("uses an explicit system region rather than inferring a country from a language", () => {
  expect(systemRadioCountry(["fr-FR"])).toBe("FR");
  expect(systemRadioCountry(["en-GB"])).toBe("GB");
  expect(systemRadioCountry(["fr", "en"])).toBe("");
  expect(systemRadioCountry(["invalid_locale", "de-DE"])).toBe("DE");
  expect(radioCountryPreference({ getItem: () => '"Canada"' }, ["fr-FR"])).toBe("Canada");
  expect(() => radioCountryPreference({ getItem: () => "{broken" }, ["fr-FR"])).toThrow();
});

it("reset ignores saved country and clears station filters", async () => {
  const { resetRadioCriteria } = await import("./location");
  expect(resetRadioCriteria(["en-US"], false)).toEqual({
    country: "US",
    name: "",
    tag: "",
    secureOnly: false,
  });
  expect(resetRadioCriteria(["fr"], true).country).toBe("");
});

it("follows a new audible station once and ignores buffering, manual browsing and unknown countries", () => {
  const station: Station = {
    uuid: "example",
    name: "Example",
    country: "France",
    countryCode: "FR",
    tags: "",
    codec: "",
    bitrate: 0,
  };
  const [current, setCurrent] = createSignal<Station>(station);
  const [status, setStatus] = createSignal("connecting");
  const [revision, setRevision] = createSignal(1);
  const selections: string[] = [];
  const dispose = createRoot((dispose) => {
    followRadioCountry({ station: current, status, revision }, (code) => selections.push(code));
    return dispose;
  });
  try {
    expect(selections).toEqual([]);
    setStatus("playing");
    setStatus("connecting");
    setStatus("playing");
    expect(selections).toEqual(["FR"]);
    setStatus("connecting");
    setRevision(2);
    setCurrent({ ...station, countryCode: "GB" });
    setStatus("playing");
    expect(selections).toEqual(["FR", "GB"]);
    setStatus("connecting");
    setRevision(3);
    setCurrent({ ...station, countryCode: "" });
    setStatus("playing");
    expect(selections).toEqual(["FR", "GB"]);
  } finally {
    dispose();
  }
});

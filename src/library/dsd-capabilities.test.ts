import { expect, it } from "vitest";
import { dsdFacts, parseDsdCapabilities } from "./dsd-capabilities";
const native = {
  label: "DSD64",
  native_pcm: true,
  listening_rate: 88200,
  measurement_rate: 352800,
  reason: null,
};
it("presents source DSD separately from explicitly converted listening and measurement PCM", () => {
  const facts = dsdFacts({ codec: "dsd", dsd: parseDsdCapabilities(native) });
  expect(facts?.label).toBe("DSD64");
  expect(facts?.playback).toContain("PCM");
  expect(facts?.measurement).toContain("PCM");
  expect(facts?.converted).toBe(true);
  expect(facts?.unavailable).toBe(false);
});
it("keeps unknown old-server support distinct from an explicit unsupported profile", () => {
  expect(dsdFacts({ codec: "dsd" })?.unavailable).toBe(false);
  expect(dsdFacts({ codec: "dsd" })?.converted).toBe(false);
  expect(dsdFacts({ codec: "flac" })).toBeNull();
  const unavailable = parseDsdCapabilities({
    ...native,
    label: "DSD256",
    native_pcm: false,
    listening_rate: null,
    measurement_rate: null,
    reason: "unsupported_clock",
  });
  expect(dsdFacts({ codec: "dsd", dsd: unavailable })?.unavailable).toBe(true);
  expect(dsdFacts({ codec: "dsd", dsd: unavailable })?.converted).toBe(false);
  const unknown = parseDsdCapabilities({
    ...unavailable,
    native_pcm: null,
    reason: "source_properties_unavailable",
  });
  expect(dsdFacts({ codec: "dsd", dsd: unknown })?.unavailable).toBe(false);
});
it("refuses malformed or contradictory server capabilities without inferring them locally", () => {
  for (const bad of [
    { ...native, native_pcm: "yes" },
    { ...native, listening_rate: null },
    { ...native, measurement_rate: -1 },
    { ...native, reason: "unsupported" },
    { ...native, native_pcm: false },
    { ...native, label: 64 },
  ])
    expect(() => parseDsdCapabilities(bad)).toThrow();
});

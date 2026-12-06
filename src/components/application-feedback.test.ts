import { createRoot } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { ApplicationFeedback } from "./ApplicationFeedback";
import { changeLanguage } from "../i18n";
const fixture = vi.hoisted(() => ({ feedback: vi.fn() }));
vi.mock("./Feedback", () => ({ Feedback: fixture.feedback }));
vi.mock("../library/context", () => ({
  useLibrary: () => ({
    presentation: { error: () => "TV failure" },
    networkAudio: { error: () => "Network failure" },
    mtv: { error: () => "MTV failure" },
    albumVideo: { error: () => "Video failure" },
    idleSession: { error: () => "Idle failure" },
  }),
}));
afterEach(() => changeLanguage("fr"));
it.each([
  {
    language: "fr" as const,
    titles: ["Diffusion TV", "Sorties réseau", "MTV", "Lecture vidéo", undefined],
  },
  {
    language: "en" as const,
    titles: ["TV sharing", "Network outputs", "MTV", "Video playback", undefined],
  },
])("localizes resident notification categories in $language", ({ language, titles }) => {
  changeLanguage(language);
  fixture.feedback.mockClear();
  createRoot((dispose) => {
    ApplicationFeedback();
    dispose();
  });
  expect(fixture.feedback.mock.calls.map(([props]) => props.title)).toEqual(titles);
});

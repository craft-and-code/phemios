import { createRoot, getOwner, runWithOwner } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import type { Feedback } from "../components/Feedback";
import type { ProductVersions } from "../components/ProductVersions";
import { SettingsAbout } from "./SettingsAbout";

const fixture = vi.hoisted(() => ({
  runtime: vi.fn(),
  feedback: vi.fn<(props: Parameters<typeof Feedback>[0]) => undefined>(),
  versions: vi.fn<(props: Parameters<typeof ProductVersions>[0]) => undefined>(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
  template: () => () => {
    const node: Record<string, unknown> = { addEventListener: () => {} };
    node.firstChild = node.nextSibling = node;
    return node;
  },
  insert: () => {},
}));
vi.mock("../platform/desktop", () => ({
  getRuntimeInfo: fixture.runtime,
  openExternalLink: async () => {},
}));
vi.mock("../components/Feedback", () => ({ Feedback: fixture.feedback }));
vi.mock("../components/ProductVersions", () => ({ ProductVersions: fixture.versions }));

afterEach(() => vi.resetAllMocks());

it("shows an unavailable runtime and keeps product and external credit rows usable", async () => {
  fixture.runtime.mockRejectedValueOnce(new Error("Runtime unavailable"));
  const { dispose, owner } = createRoot((dispose) => {
    SettingsAbout();
    const owner = getOwner();
    return { dispose, owner };
  });
  try {
    const versions = fixture.versions.mock.calls[0]![0];
    const feedback = fixture.feedback.mock.calls[0]![0];
    await vi.waitFor(() => expect(feedback.message).toContain("Runtime unavailable"));
    expect(runWithOwner(owner, () => versions.rows)).toEqual([
      { name: "Phémios", version: "—" },
      { name: "Aède", version: "—", url: "https://craft-and-code.github.io/aede/" },
      {
        name: "FlacCompagnon Core",
        version: "—",
        url: "https://craft-and-code.github.io/FlacCompagnon/",
      },
    ]);
    expect(fixture.versions.mock.calls[1]![0].rows).toContainEqual({
      name: "Radio Browser",
      url: "https://www.radio-browser.info/",
      version: "",
    });
    expect(fixture.versions).toHaveBeenCalledTimes(3);
  } finally {
    dispose();
  }
});

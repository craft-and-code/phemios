import { createRoot, getOwner, runWithOwner } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import type { Feedback } from "../components/Feedback";
import { SettingsServices } from "./SettingsServices";

const fixture = vi.hoisted(() => ({
  localStatus: vi.fn(),
  feedback: vi.fn<(props: Parameters<typeof Feedback>[0]) => undefined>(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  createComponent: (await import("solid-js")).createComponent,
  delegateEvents: () => {},
  template: () => () => {
    const node: Record<string, unknown> = {
      addEventListener: () => {},
      setAttribute: () => {},
    };
    node.firstChild = node.nextSibling = node;
    return node;
  },
  insert: () => {},
}));
vi.mock("../platform/desktop", () => ({
  localStatus: fixture.localStatus,
  saveLocalKeys: vi.fn(),
}));
vi.mock("../library/context", () => ({
  useLibrary: () => ({
    demo: false,
    origins: () => [],
    localSession: () => undefined,
    serverSession: () => undefined,
    tasks: {
      enrichmentPending: () => false,
      jobs: () => [],
      error: () => "",
      monitor: () => undefined,
    },
  }),
}));
vi.mock("../library/tool-preferences", () => ({
  createToolPreferences: () => ({ value: () => ({ excluded: [] }), error: () => "" }),
}));
vi.mock("../components/Feedback", () => ({ Feedback: fixture.feedback }));
vi.mock("../components/Icon", () => ({ Icon: () => undefined }));
vi.mock("../components/ActionButton", () => ({ ActionButton: () => undefined }));
vi.mock("../components/EnrichmentOptionsView", () => ({ EnrichmentOptionsView: () => undefined }));
vi.mock("../../packages/ui/CheckboxRow", () => ({ CheckboxRow: () => undefined }));
vi.mock("./SettingsJamBase", () => ({ SettingsJamBase: () => undefined }));
vi.mock("./SettingsSourceReview", () => ({ SettingsSourceReview: () => undefined }));

afterEach(() => vi.resetAllMocks());

it("keeps external-service settings usable and reports a failed native status read", async () => {
  fixture.localStatus.mockRejectedValueOnce(new Error("Native key status unavailable"));
  const { dispose, owner } = createRoot((dispose) => {
    SettingsServices();
    return { dispose, owner: getOwner() };
  });
  try {
    expect(fixture.localStatus).toHaveBeenCalledOnce();
    await vi.waitFor(
      () =>
        expect(
          fixture.feedback.mock.calls.map(([props]) => runWithOwner(owner, () => props.message)),
        ).toContain("Native key status unavailable"),
      { timeout: 150 },
    );
  } finally {
    dispose();
  }
});

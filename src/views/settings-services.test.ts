import { createRoot, getOwner, runWithOwner } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import type { ApiKeyField } from "../components/ApiKeyField";
import type { Feedback } from "../components/Feedback";
import { SettingsServices } from "./SettingsServices";

const fixture = vi.hoisted(() => ({
  identity: {},
  localStatus: vi.fn(),
  discogsSave: vi.fn(),
  field: vi.fn<(props: Parameters<typeof ApiKeyField>[0]) => undefined>(),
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
  saveDiscogsToken: fixture.discogsSave,
}));
vi.mock("../library/account-preferences", () => ({
  interfaceProfileIdentity: () => fixture.identity,
}));
vi.mock("../library/context", () => ({
  useLibrary: () => ({
    demo: false,
    source: () => "local",
    session: () => undefined,
    listenBrainz: {
      supported: () => false,
      status: () => undefined,
      busy: () => false,
      error: () => "",
      change: vi.fn(),
    },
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
vi.mock("../components/ApiKeyField", () => ({ ApiKeyField: fixture.field }));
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

it("saves and removes the Discogs token through the native bridge, returning only configured state", async () => {
  const status = (configured: boolean) => ({
    enabled: false,
    running: false,
    roots: [],
    keys: { fanart: false, acoustid: false, discogs: configured },
  });
  fixture.localStatus.mockResolvedValue(status(false));
  fixture.discogsSave.mockImplementation(async (_token, remove) => {
    fixture.localStatus.mockResolvedValue(status(!remove));
  });
  const { dispose, owner } = createRoot((dispose) => {
    SettingsServices();
    return { dispose, owner: getOwner() };
  });
  try {
    await vi.waitFor(() =>
      expect(fixture.field.mock.calls.some(([props]) => props.label === "Discogs")).toBe(true),
    );
    const field = fixture.field.mock.calls.find(([props]) => props.label === "Discogs")![0];
    await vi.waitFor(() => expect(runWithOwner(owner, () => field.disabled)).toBe(false));
    runWithOwner(owner, () => field.onInput("fictional-discogs-token-12345"));
    runWithOwner(owner, () => field.onSave(false));
    await vi.waitFor(() =>
      expect(fixture.discogsSave).toHaveBeenCalledWith("fictional-discogs-token-12345", false),
    );
    await vi.waitFor(() => expect(runWithOwner(owner, () => field.configured)).toBe(true));
    expect(runWithOwner(owner, () => field.value)).toBe("");
    runWithOwner(owner, () => field.onSave(true));
    await vi.waitFor(() => expect(fixture.discogsSave).toHaveBeenLastCalledWith("", true));
    await vi.waitFor(() => expect(runWithOwner(owner, () => field.configured)).toBe(false));
  } finally {
    dispose();
  }
});
it("disables Discogs storage on an older native host", async () => {
  fixture.localStatus.mockResolvedValue({ keys: { fanart: false, acoustid: false } });
  const { dispose, owner } = createRoot((dispose) => {
    SettingsServices();
    return { dispose, owner: getOwner() };
  });
  try {
    await vi.waitFor(() =>
      expect(fixture.field.mock.calls.some(([props]) => props.label === "Discogs")).toBe(true),
    );
    const field = fixture.field.mock.calls.find(([props]) => props.label === "Discogs")![0];
    expect(runWithOwner(owner, () => field.disabled)).toBe(true);
    expect(fixture.discogsSave).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

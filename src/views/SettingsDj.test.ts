import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import type { DjSettingsView } from "../components/DjSettingsView";
import { changeLanguage, locale } from "../i18n";
import { SettingsDj } from "./SettingsDj";

const fixture = vi.hoisted(() => ({
  library: vi.fn(),
  assistant: vi.fn(),
  generate: vi.fn(),
  view: undefined as Parameters<typeof DjSettingsView>[0] | undefined,
}));
vi.mock("../library/context", () => ({ useLibrary: fixture.library }));
vi.mock("../library/assistant", () => ({ createAssistantConfiguration: fixture.assistant }));
vi.mock("../platform/desktop", () => ({ generateDjPreview: fixture.generate }));
vi.mock("../components/DjSettingsView", () => ({
  DjSettingsView: (props: Parameters<typeof DjSettingsView>[0]) => {
    fixture.view = props;
  },
}));
const view = () => fixture.view!;
function mount(saved: string | null = null) {
  const local = { account: { role: "user" }, nativeSession: "ticket" };
  const [owner, setOwner] = createSignal(local);
  const [config, setConfig] = createSignal({ model: "fictional-model" });
  const [index, setIndex] = createSignal(8);
  const [policy, setPolicy] = createSignal("initial");
  const rows = [
    { index: 8, reference: "track:@phemios/local/1", title: "First", artist: "Overture" },
    { index: 4, reference: "track:@phemios/local/2", title: "Second", artist: "Finale" },
    { index: 7, reference: "track:server", title: "Third", artist: "Other" },
  ];
  fixture.library.mockReturnValue({
    sessionFor: owner,
    localSession: owner,
    serverSession: () => undefined,
    source: () => "local",
    session: owner,
    accountChanging: () => false,
    parental: { available: () => true, viewScope: policy },
    player: {
      state: () => ({
        status: "playing",
        index: index(),
        reference: rows.find((row) => row.index === index())?.reference,
        repeat: "off",
      }),
      queue: () => rows,
    },
  });
  fixture.assistant.mockReturnValue(() => ({ config: config(), supported: true }));
  fixture.generate.mockReset();
  vi.stubGlobal("localStorage", { getItem: () => saved, setItem: vi.fn() });
  const dispose = createRoot((end) => {
    SettingsDj({ onConfigure: vi.fn() });
    return end;
  });
  return { dispose, setIndex, setOwner, setConfig, setPolicy };
}
afterEach(() => vi.unstubAllGlobals());

it("keeps the conversation bounded, offers a new take and never saves the dialogue", async () => {
  const app = mount();
  try {
    for (let i = 1; i <= 5; i++) {
      view().onListener("Message " + i);
      fixture.generate.mockResolvedValueOnce("Script " + i);
      await view().onPreview();
    }
    const [preview, context] = fixture.generate.mock.lastCall!;
    expect(preview.recent.map((turn: { script: string }) => turn.script)).toEqual([
      "Script 2",
      "Script 3",
      "Script 4",
    ]);
    expect(preview.listener).toBe("Message 5");
    expect(context).toEqual({ kind: "fictional" });
    expect(view().turns).toHaveLength(3);
    expect(view().listener).toBe("");
    view().onSave();
    expect(localStorage.setItem).toHaveBeenCalledOnce();
    expect(JSON.stringify(vi.mocked(localStorage.setItem).mock.calls)).not.toMatch(
      /Script|Message/,
    );
    view().onReset();
    expect(view().turns).toEqual([]);
  } finally {
    app.dispose();
  }
});

it("isolates live preview facts and discards a late reply when the track changes", async () => {
  const app = mount();
  try {
    view().onProgramme("queue");
    view().onListener("Et après ?");
    let resolve!: (value: string) => void;
    fixture.generate.mockImplementationOnce(
      () =>
        new Promise<string>((done) => {
          resolve = done;
        }),
    );
    const pending = view().onPreview();
    expect(fixture.generate).toHaveBeenCalledWith(
      expect.objectContaining({ listener: "Et après ?" }),
      {
        kind: "queue",
        current: { title: "First", artist: "Overture" },
        next: { title: "Second", artist: "Finale" },
      },
      { source: "local", session: "ticket" },
    );
    app.setIndex(4);
    resolve("old");
    await pending;
    expect(view().turns).toEqual([]);
    expect(view().queue?.next).toBeUndefined();
    expect(view().busy).toBe(false);
  } finally {
    app.dispose();
  }
});

it("keeps a failed message for retry, then retires dialogue on a change of voice, user or provider", async () => {
  const app = mount();
  try {
    fixture.generate.mockRejectedValueOnce(Error("offline"));
    view().onListener("Encore ?");
    await view().onPreview();
    expect(view().listener).toBe("Encore ?");
    expect(view().error).toBe("offline");
    fixture.generate.mockResolvedValue("Voilà.");
    for (const change of [
      () => view().onChange({ character: "kid" }),
      () => app.setOwner({ account: { role: "user" }, nativeSession: "next" }),
      () => app.setConfig({ model: "other" }),
      () => app.setPolicy("changed"),
      () => view().onProgramme("queue"),
    ]) {
      await view().onPreview();
      expect(view().turns).toHaveLength(1);
      change();
      expect(view().turns).toEqual([]);
    }
  } finally {
    app.dispose();
  }
});

it("tests unsaved profiles and sends only the hosts currently on air", async () => {
  const app = mount();
  try {
    fixture.generate.mockResolvedValue("Try this.");
    view().onListener("Garde cette question");
    view().onChange({
      profiles: { solange: "Speak softly.", kid: "Talk fast.", marceau: "Private draft." },
      character: "solange",
    });
    await view().onPreview();
    expect(fixture.generate.mock.lastCall![0].direction).toBe("Speak softly.");
    expect(fixture.generate.mock.lastCall![0].listener).toBe("Garde cette question");
    expect(fixture.generate.mock.lastCall![0].partnerDirection).toBeUndefined();
    expect(localStorage.setItem).not.toHaveBeenCalled();
    view().onChange({ partner: "kid" });
    await view().onPreview();
    const [brief] = fixture.generate.mock.lastCall!;
    expect(brief.partnerDirection).toBe("Talk fast.");
    expect(JSON.stringify(brief)).not.toContain("Private draft.");
    expect(brief.recent).toEqual([]);
    view().onChange({ character: "kid" });
    expect(view().value.partner).toBeNull();
    view().onSave();
    const saved = JSON.parse(vi.mocked(localStorage.setItem).mock.lastCall![1]);
    expect(saved.profiles).toEqual({
      solange: "Speak softly.",
      kid: "Talk fast.",
      marceau: "Private draft.",
    });
  } finally {
    app.dispose();
  }
});

it("previews separate directions for active hosts and only stores them on explicit save", async () => {
  const app = mount();
  try {
    fixture.generate.mockResolvedValue("Try this.");
    const instructions = { marceau: "  Sans slogans. ", kid: "Parie.", zed: "Off air." };
    view().onChange({ instructions, profiles: { kid: "Bref." } });
    await view().onPreview();
    const [solo] = fixture.generate.mock.lastCall!;
    expect(solo.instructions).toBe("Sans slogans.");
    expect(solo.direction).toBeUndefined();
    expect(solo.partnerInstructions).toBeUndefined();
    expect(JSON.stringify(solo)).not.toMatch(/Off air|Parie|Bref/);
    view().onListener("La suite ?");
    view().onChange({ partner: "kid" });
    await view().onPreview();
    const [duet] = fixture.generate.mock.lastCall!;
    expect(duet).toMatchObject({
      partnerDirection: "Bref.",
      partnerInstructions: "Parie.",
      listener: "La suite ?",
      recent: [],
    });
    expect(JSON.stringify(duet)).not.toContain("Off air");
    view().onChange({ instructions: { ...instructions, kid: " " } });
    expect(view().turns).toEqual([]);
    await view().onPreview();
    expect(fixture.generate.mock.lastCall![0].partnerInstructions).toBeUndefined();
    expect(localStorage.setItem).not.toHaveBeenCalled();
    view().onSave();
    const saved = JSON.parse(vi.mocked(localStorage.setItem).mock.lastCall![1]);
    expect(saved.instructions).toEqual({ marceau: instructions.marceau, zed: instructions.zed });
    expect(saved.profiles).toEqual({ kid: "Bref." });
  } finally {
    app.dispose();
  }
});

it("keeps the dialogue when only the future on-air frequency changes", async () => {
  const app = mount();
  try {
    fixture.generate.mockResolvedValue("À toi.");
    await view().onPreview();
    view().onChange({ cadence: "8" });
    expect(view().turns).toHaveLength(1);
    view().onChange({ style: "metal" });
    expect(view().turns).toEqual([]);
  } finally {
    app.dispose();
  }
});

it("follows the interface language and discards a pending take from the previous language", async () => {
  const language = locale();
  changeLanguage("fr");
  const app = mount();
  try {
    fixture.generate.mockResolvedValueOnce("Bonjour.");
    await view().onPreview();
    expect(fixture.generate.mock.lastCall![0].language).toBe("fr");
    view().onListener("La suite ?");
    let reply!: (value: string) => void;
    fixture.generate.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          reply = resolve;
        }),
    );
    const pending = view().onPreview();
    changeLanguage("en");
    reply("À ton tour.");
    await pending;
    expect(view().turns).toEqual([]);
    expect(view().listener).toBe("");
    fixture.generate.mockResolvedValueOnce("Hello.");
    await view().onPreview();
    expect(fixture.generate.mock.lastCall![0]).toMatchObject({
      language: "en",
      recent: [],
      take: 0,
    });
    changeLanguage("fr");
    expect(view().turns).toEqual([]);
  } finally {
    app.dispose();
    changeLanguage(language);
  }
});

it.each(["{", "null", "[]"])(
  "protects unreadable settings (%s) until an explicit reset and save",
  (saved) => {
    const app = mount(saved);
    try {
      expect(view().storageError).not.toBe("");
      view().onChange({ style: "metal" });
      view().onSave();
      expect(localStorage.setItem).not.toHaveBeenCalled();
      view().onRestoreDefaults();
      expect(localStorage.setItem).not.toHaveBeenCalled();
      expect(view().storageError).toBe("");
      view().onSave();
      expect(localStorage.setItem).toHaveBeenCalledOnce();
      expect(JSON.parse(vi.mocked(localStorage.setItem).mock.lastCall![1]).style).toBe("open");
    } finally {
      app.dispose();
    }
  },
);

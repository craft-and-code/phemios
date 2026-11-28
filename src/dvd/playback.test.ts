import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createDvdPlayback } from "./playback";
import type { AccountSession } from "../library/server";
import type { DvdAction } from "./model";
const token = "00000000000000000000000000000001";
const media = {
  name: "Example concert",
  status: "playing",
  positionMs: 1000,
  durationMs: 120000,
  title: 1,
  titles: 2,
  chapter: 0,
  chapters: 3,
  audio: 1,
  subtitle: -1,
  audios: [{ id: 1, label: "Stereo" }],
  subtitles: [{ id: -1, label: "Off" }],
  error: "",
};
function fixture(call: (action: DvdAction) => Promise<unknown>) {
  return createRoot((dispose) => {
    const [owner, setOwner] = createSignal({
      nativeSession: "1",
      account: { id: "example" },
    } as AccountSession);
    const [allowed, setAllowed] = createSignal(true);
    const prepare = vi.fn(async () => {});
    const dvd = createDvdPlayback({
      owner,
      source: () => "local",
      identity: owner,
      allowed,
      prepare,
      device: () => "",
      policy: () => "without-effects",
      profile: async () => "{}",
      volume: async () => 0.5,
      revision: () => 0,
      rememberVolume: () => {},
      call: (_source, _owner, action) => call(action),
    });
    return { dvd, dispose, setOwner, setAllowed, prepare };
  });
}
it("cancelling the picker leaves the current audio untouched", async () => {
  const f = fixture(async () => null);
  try {
    await f.dvd.open("iso");
    expect(f.prepare).not.toHaveBeenCalled();
    expect(f.dvd.active()).toBe(false);
  } finally {
    f.dispose();
  }
});
it("retains DVD playback on refresh, pauses for another source and resumes the same token", async () => {
  const calls: DvdAction[] = [];
  const f = fixture(async (action) => {
    calls.push(action);
    return action.kind === "select"
      ? { token, name: media.name }
      : action.kind === "start" || action.kind === "control"
        ? { token, media: { ...media, status: action.kind === "control" ? "paused" : "playing" } }
        : null;
  });
  try {
    await f.dvd.open("folder");
    expect(f.dvd.active()).toBe(true);
    expect(f.dvd.selection()?.token).toBe(token);
    await f.dvd.pauseForHandoff();
    expect(f.dvd.active()).toBe(false);
    expect(f.dvd.selection()?.media.status).toBe("paused");
    await f.dvd.resume();
    expect(f.dvd.active()).toBe(true);
    expect(calls.filter((c) => c.kind === "start")).toHaveLength(2);
  } finally {
    f.dispose();
  }
});
it("a late selected source is retired after an account change", async () => {
  let resolve!: (value: unknown) => void;
  const calls: DvdAction[] = [];
  const f = fixture((action) => {
    calls.push(action);
    return action.kind === "select"
      ? new Promise((done) => {
          resolve = done;
        })
      : Promise.resolve(null);
  });
  try {
    const opening = f.dvd.open("disc");
    f.setOwner({ nativeSession: "2", account: { id: "other" } } as AccountSession);
    resolve({ token, name: media.name });
    await opening;
    expect(f.dvd.active()).toBe(false);
    expect(f.dvd.busy()).toBe(false);
    expect(calls).toContainEqual({ kind: "stop", token });
    expect(f.prepare).not.toHaveBeenCalled();
  } finally {
    f.dispose();
  }
});
it("supervised admission refuses the native picker", async () => {
  const call = vi.fn(async () => null),
    f = fixture(call);
  try {
    f.setAllowed(false);
    await f.dvd.open("iso");
    expect(call).not.toHaveBeenCalled();
    expect(f.dvd.error()).toContain("indisponible");
  } finally {
    f.dispose();
  }
});

it("a DVD start overtaken by another source cannot publish or resume its late audio", async () => {
  let finish!: (value: unknown) => void;
  let entered!: () => void;
  const starting = new Promise<void>((done) => {
    entered = done;
  });
  const calls: DvdAction[] = [];
  const f = fixture(async (action) => {
    calls.push(action);
    if (action.kind === "select") return { token, name: media.name };
    if (action.kind === "start") {
      entered();
      return new Promise((done) => {
        finish = done;
      });
    }
    return null;
  });
  try {
    const opening = f.dvd.open("folder");
    await starting;
    await f.dvd.pauseForHandoff();
    expect(f.dvd.active()).toBe(false);
    finish({ token, media });
    await opening;
    expect(f.dvd.active()).toBe(false);
    expect(f.dvd.selection()).toBeUndefined();
    expect(calls).toContainEqual({ kind: "stop", token });
  } finally {
    f.dispose();
  }
});
it("a failed native Stop remains visible after the local selection is retired", async () => {
  const f = fixture(async (action) => {
    if (action.kind === "select") return { token, name: media.name };
    if (action.kind === "start") return { token, media };
    if (action.kind === "stop") throw Error("Arrêt du lecteur impossible");
    return null;
  });
  try {
    await f.dvd.open("folder");
    await f.dvd.stop();
    expect(f.dvd.selection()).toBeUndefined();
    expect(f.dvd.error()).toBe("Arrêt du lecteur impossible");
  } finally {
    f.dispose();
  }
});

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
    let handedOff = false;
    const handoff = f.dvd.pauseForHandoff().then(() => {
      handedOff = true;
    });
    await Promise.resolve();
    expect(f.dvd.active()).toBe(false);
    try {
      expect(handedOff).toBe(false);
    } finally {
      finish({ token, media });
      await opening;
      await handoff;
    }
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

it("refresh discovers an idle DVD without taking audio, and Play admits that same token", async () => {
  const calls: DvdAction[] = [];
  const f = fixture(async (action) => {
    calls.push(action);
    if (action.kind === "refresh") return { token, media: { ...media, status: "idle" } };
    if (action.kind === "start") return { token, media };
    return null;
  });
  try {
    await f.dvd.refresh();
    expect(f.dvd.selection()?.media.status).toBe("idle");
    expect(f.dvd.active()).toBe(false);
    expect(f.prepare).not.toHaveBeenCalled();
    await f.dvd.resume();
    expect(f.dvd.playing()).toBe(true);
    expect(calls).toContainEqual(expect.objectContaining({ kind: "start", token }));
  } finally {
    f.dispose();
  }
});
it("DVD refresh and ejection cannot interrupt playing media; a paused DVD can eject", async () => {
  const calls: DvdAction[] = [];
  const f = fixture(async (action) => {
    calls.push(action);
    if (action.kind === "select") return { token };
    if (action.kind === "start") return { token, media };
    if (action.kind === "control") return { token, media: { ...media, status: "paused" } };
    return null;
  });
  try {
    await f.dvd.open("disc");
    await f.dvd.refresh();
    await f.dvd.eject();
    expect(calls.some((a) => a.kind === "refresh" || a.kind === "eject")).toBe(false);
    await f.dvd.pause();
    await f.dvd.eject();
    expect(calls).toContainEqual({ kind: "eject", token });
    expect(f.dvd.selection()).toBeUndefined();
  } finally {
    f.dispose();
  }
});
it("a late DVD discovery is retired after logout", async () => {
  let finish!: (value: unknown) => void;
  const calls: DvdAction[] = [];
  const f = fixture(async (action) => {
    calls.push(action);
    return action.kind === "refresh"
      ? new Promise((done) => {
          finish = done;
        })
      : null;
  });
  try {
    const refreshing = f.dvd.refresh();
    f.setOwner({ nativeSession: "2", account: { id: "other" } } as AccountSession);
    finish({ token, media: { ...media, status: "idle" } });
    await refreshing;
    expect(f.dvd.selection()).toBeUndefined();
    expect(calls).toContainEqual({ kind: "stop", token });
  } finally {
    f.dispose();
  }
});
it("an ejection failure preserves the selected DVD and exposes the error", async () => {
  const f = fixture(async (action) => {
    if (action.kind === "refresh") return { token, media: { ...media, status: "idle" } };
    if (action.kind === "eject") throw Error("Éjection impossible");
    return null;
  });
  try {
    await f.dvd.refresh();
    await f.dvd.eject();
    expect(f.dvd.selection()?.token).toBe(token);
    expect(f.dvd.error()).toBe("Éjection impossible");
  } finally {
    f.dispose();
  }
});

it("cancelled DVD discovery retains its transport slot and retires the late native grant", async () => {
  let finish!: (value: unknown) => void;
  const calls: DvdAction[] = [];
  const f = fixture(async (action) => {
    calls.push(action);
    return action.kind === "refresh"
      ? new Promise((done) => {
          finish = done;
        })
      : null;
  });
  try {
    const work = f.dvd.refresh();
    expect(f.dvd.refreshing()).toBe(true);
    f.dvd.cancelRefresh();
    expect(f.dvd.refreshing()).toBe(false);
    expect(f.dvd.busy()).toBe(true);
    await f.dvd.refresh();
    expect(calls.filter((action) => action.kind === "refresh")).toHaveLength(1);
    finish({ token, media: { ...media, status: "idle" } });
    await work;
    expect(f.dvd.busy()).toBe(false);
    expect(f.dvd.selection()).toBeUndefined();
    expect(calls).toContainEqual({ kind: "stop", token });
  } finally {
    f.dispose();
  }
});

it("cancelling a refresh retires the old selected token after native discovery replaces it", async () => {
  let finish!: (value: unknown) => void;
  let reads = 0;
  const successor = "00000000000000000000000000000002";
  const calls: DvdAction[] = [];
  const f = fixture(async (action) => {
    calls.push(action);
    if (action.kind !== "refresh") return null;
    if (++reads === 1) return { token, media: { ...media, status: "idle" } };
    return new Promise((done) => {
      finish = done;
    });
  });
  try {
    await f.dvd.refresh();
    const work = f.dvd.refresh();
    f.dvd.cancelRefresh();
    finish({ token: successor, media: { ...media, status: "idle" } });
    await work;
    expect(f.dvd.selection()).toBeUndefined();
    expect(calls).toContainEqual({ kind: "stop", token: successor });
    await f.dvd.resume();
    expect(calls.some((action) => action.kind === "start")).toBe(false);
  } finally {
    f.dispose();
  }
});

it("refuses handoff when retiring an unconfirmed native Start fails", async () => {
  let finish!: (value: unknown) => void;
  const f = fixture(async (action) => {
    if (action.kind === "select") return { token };
    if (action.kind === "start")
      return new Promise((done) => {
        finish = done;
      });
    if (action.kind === "stop") throw Error("Stop DVD refusé");
    return null;
  });
  try {
    const opening = f.dvd.open("folder");
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    const retiring = expect(f.dvd.pauseForHandoff()).rejects.toThrow("Stop DVD refusé");
    finish({ token, media });
    await retiring;
    await opening;
    expect(f.dvd.active()).toBe(false);
  } finally {
    f.dispose();
  }
});

it("retries a refused DVD Stop before allowing any later handoff", async () => {
  let stops = 0;
  const f = fixture(async (action) => {
    if (action.kind === "select") return { token };
    if (action.kind === "start") return { token, media };
    if (action.kind === "stop" && ++stops < 3) throw Error("Stop non confirmé");
    return null;
  });
  try {
    await f.dvd.open("folder");
    await f.dvd.stop();
    expect(f.dvd.error()).toBe("Stop non confirmé");
    await expect(f.dvd.pauseForHandoff()).rejects.toThrow("Stop non confirmé");
    expect(stops).toBe(2);
    await f.dvd.pauseForHandoff();
    expect(stops).toBe(3);
  } finally {
    f.dispose();
  }
});

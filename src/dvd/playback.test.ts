import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createDvdPlayback } from "./playback";
import { changeLanguage, locale } from "../i18n";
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
it("translates errors reported inside DVD status without translating disc titles", async () => {
  vi.useFakeTimers();
  const previous = locale();
  changeLanguage("en");
  const name = "Le lecteur DVD s’est arrêté.";
  const f = fixture(async (action) =>
    action.kind === "select"
      ? { token, name }
      : { token, media: { ...media, name, error: action.kind === "status" ? name : "" } },
  );
  try {
    await f.dvd.open("folder");
    await vi.advanceTimersByTimeAsync(250);
    expect(f.dvd.selection()?.media.name).toBe(name);
    expect(f.dvd.error()).toBe("The DVD player stopped.");
  } finally {
    f.dispose();
    changeLanguage(previous);
    vi.useRealTimers();
  }
});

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

it.each([true, false])(
  "DVD timeline retains its position and previous play state (playing: %s)",
  async (playing) => {
    const calls: DvdAction[] = [];
    let status = "playing",
      positionMs = 1000;
    const f = fixture(async (action) => {
      calls.push(action);
      if (action.kind === "select") return { token };
      if (action.kind === "start") status = "playing";
      if (action.kind === "control" && action.command.kind === "pause") status = "paused";
      if (action.kind === "control" && action.command.kind === "seek")
        positionMs = action.command.position_ms;
      return { token, media: { ...media, status, positionMs } };
    });
    try {
      await f.dvd.open("folder");
      if (!playing) await f.dvd.pause();
      calls.length = 0;
      await f.dvd.control({ kind: "seek", position_ms: 45000 });
      expect(f.dvd.selection()).toMatchObject({
        token,
        media: { positionMs: 45000, status: playing ? "playing" : "paused" },
      });
      expect(calls.filter((action) => action.kind === "start")).toHaveLength(playing ? 1 : 0);
      expect(f.dvd.error()).toBe("");
    } finally {
      f.dispose();
    }
  },
);

it.each(["replacement", "resume", "pause"] as const)(
  "a retired DVD profile failure cannot interrupt a later %s",
  async (change) => {
    const nextToken = "00000000000000000000000000000002";
    const calls: DvdAction[] = [];
    let selected = token,
      selections = 0,
      reject!: (error: Error) => void;
    let firstProfile = true;
    const f = fixture(async (action) => {
      calls.push(action);
      if (action.kind === "select") {
        selected = selections++ ? nextToken : token;
        return { token: selected };
      }
      if (action.kind === "configure" && firstProfile) {
        firstProfile = false;
        return new Promise((_resolve, fail) => {
          reject = fail;
        });
      }
      if (action.kind === "start" || action.kind === "control")
        return {
          token: action.token,
          media: { ...media, status: action.kind === "start" ? "playing" : "paused" },
        };
      return null;
    });
    const settle = async () => {
      for (let i = 0; i < 16; i++) await Promise.resolve();
    };
    try {
      await f.dvd.open("folder");
      await settle();
      expect(reject).toBeTypeOf("function");
      if (change === "replacement") await f.dvd.open("iso");
      else {
        await f.dvd.pause();
        if (change === "resume") await f.dvd.resume();
      }
      await settle();
      const before = calls.length;
      reject(Error("retired profile refused"));
      await settle();
      expect(calls.slice(before).filter((action) => action.kind === "control")).toEqual([]);
      expect(f.dvd.selection()).toMatchObject({
        token: selected,
        media: { status: change === "pause" ? "paused" : "playing" },
      });
      expect(f.dvd.error()).toBe("");
    } finally {
      f.dispose();
    }
  },
);

it.each([false, true])(
  "a DVD status read cannot overwrite a completed pause/resume (failure: %s)",
  async (failure) => {
    vi.useFakeTimers();
    let finish!: (value: unknown) => void, reject!: (error: Error) => void;
    const f = fixture(async (action) => {
      if (action.kind === "select") return { token };
      if (action.kind === "status")
        return new Promise((resolve, fail) => {
          finish = resolve;
          reject = fail;
        });
      if (action.kind === "start" || action.kind === "control")
        return {
          token,
          media: { ...media, status: action.kind === "start" ? "playing" : "paused" },
        };
      return null;
    });
    try {
      await f.dvd.open("folder");
      vi.advanceTimersByTime(250);
      expect(finish).toBeTypeOf("function");
      await f.dvd.pause();
      await f.dvd.resume();
      if (failure) reject(Error("retired status failure"));
      else finish({ token, media: { ...media, status: "paused" } });
      for (let i = 0; i < 16; i++) await Promise.resolve();
      expect(f.dvd.selection()?.media.status).toBe("playing");
      expect(f.dvd.error()).toBe("");
    } finally {
      f.dispose();
      vi.useRealTimers();
    }
  },
);

it("a current DVD profile refusal still pauses its own decoder and reports the error", async () => {
  const f = fixture(async (action) => {
    if (action.kind === "select") return { token };
    if (action.kind === "configure") throw Error("current profile refused");
    if (action.kind === "start" || action.kind === "control")
      return { token, media: { ...media, status: action.kind === "start" ? "playing" : "paused" } };
    return null;
  });
  try {
    await f.dvd.open("folder");
    for (let i = 0; i < 16; i++) await Promise.resolve();
    expect(f.dvd.selection()?.media.status).toBe("paused");
    expect(f.dvd.error()).toBe("current profile refused");
  } finally {
    f.dispose();
  }
});

it("an old DVD status cannot undo a profile-error pause", async () => {
  vi.useFakeTimers();
  let rejectProfile!: (error: Error) => void, finishStatus!: (value: unknown) => void;
  let first = true;
  const f = fixture(async (action) => {
    if (action.kind === "select") return { token };
    if (action.kind === "configure" && first) {
      first = false;
      return new Promise((_resolve, reject) => {
        rejectProfile = reject;
      });
    }
    if (action.kind === "status")
      return new Promise((resolve) => {
        finishStatus = resolve;
      });
    if (action.kind === "start" || action.kind === "control")
      return { token, media: { ...media, status: action.kind === "start" ? "playing" : "paused" } };
    return null;
  });
  const settle = async () => {
    for (let i = 0; i < 16; i++) await Promise.resolve();
  };
  try {
    await f.dvd.open("folder");
    await settle();
    vi.advanceTimersByTime(250);
    rejectProfile(Error("current profile refused"));
    await settle();
    expect(f.dvd.selection()?.media.status).toBe("paused");
    finishStatus({ token, media });
    await settle();
    expect(f.dvd.selection()?.media.status).toBe("paused");
    expect(f.dvd.error()).toBe("current profile refused");
  } finally {
    f.dispose();
    vi.useRealTimers();
  }
});

it("a late protective DVD pause cannot overwrite a later same-disc resume", async () => {
  let rejectProfile!: (error: Error) => void, finishPause!: (value: unknown) => void;
  let firstProfile = true,
    firstPause = true;
  const f = fixture(async (action) => {
    if (action.kind === "select") return { token };
    if (action.kind === "configure" && firstProfile) {
      firstProfile = false;
      return new Promise((_resolve, reject) => {
        rejectProfile = reject;
      });
    }
    if (action.kind === "control" && firstPause) {
      firstPause = false;
      return new Promise((resolve) => {
        finishPause = resolve;
      });
    }
    if (action.kind === "start" || action.kind === "control")
      return { token, media: { ...media, status: action.kind === "start" ? "playing" : "paused" } };
    return null;
  });
  const settle = async () => {
    for (let i = 0; i < 16; i++) await Promise.resolve();
  };
  try {
    await f.dvd.open("folder");
    await settle();
    rejectProfile(Error("retired profile refused"));
    await settle();
    expect(finishPause).toBeTypeOf("function");
    await f.dvd.pause();
    await f.dvd.resume();
    finishPause({ token, media: { ...media, status: "paused" } });
    await settle();
    expect(f.dvd.selection()?.media.status).toBe("playing");
    expect(f.dvd.error()).toBe("");
  } finally {
    f.dispose();
  }
});

it("retains an ISO source across mode stops and restores its exact native choice", async () => {
  const id = "00000000000000000000000000000002";
  const calls: DvdAction[] = [];
  const f = fixture(async (action) => {
    calls.push(action);
    if (action.kind === "sources")
      return [{ id, name: "Example.iso", kind: "iso", drive: null, ready: true }];
    if (action.kind === "select") return { token, name: media.name, sourceId: id };
    if (action.kind === "activate") return { token, media: { ...media, status: "idle" } };
    if (action.kind === "start") return { token, media };
    return null;
  });
  try {
    await f.dvd.open("iso");
    expect(f.dvd.sourceId()).toBe(id);
    await f.dvd.stop();
    expect(f.dvd.selection()).toBeUndefined();
    expect(f.dvd.sourceId()).toBe(id);
    await f.dvd.playSource();
    expect(calls).toContainEqual({ kind: "activate", id });
    expect(f.dvd.playing()).toBe(true);
    f.setOwner({ nativeSession: "2", account: { id: "other" } } as AccountSession);
    expect(f.dvd.sources()).toEqual([]);
    expect(f.dvd.sourceId()).toBe("");
  } finally {
    f.dispose();
  }
});
it("an empty DVD reader can be selected without opening or starting a decoder", async () => {
  const id = "00000000000000000000000000000002",
    call = vi.fn(async (action: DvdAction) =>
      action.kind === "sources"
        ? [{ id, name: "Reader 2", kind: "disc", drive: "0000000000000003", ready: false }]
        : null,
    ),
    f = fixture(call);
  try {
    await f.dvd.refreshSources();
    await f.dvd.choose(id);
    expect(f.dvd.sourceId()).toBe(id);
    expect(f.dvd.selection()).toBeUndefined();
    expect(call.mock.calls.map(([action]) => action.kind)).toEqual(["sources"]);
    expect(f.prepare).not.toHaveBeenCalled();
  } finally {
    f.dispose();
  }
});
it("a late source list cannot enter the successor account", async () => {
  let finish!: (value: unknown) => void;
  const f = fixture(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  try {
    const listing = f.dvd.refreshSources();
    f.setOwner({ nativeSession: "2", account: { id: "other" } } as AccountSession);
    finish([
      {
        id: "00000000000000000000000000000002",
        name: "Old private ISO",
        kind: "iso",
        drive: null,
        ready: true,
      },
    ]);
    await listing;
    expect(f.dvd.sources()).toEqual([]);
    expect(f.dvd.sourceId()).toBe("");
  } finally {
    f.dispose();
  }
});

function windowInput() {
  const calls: DvdAction[] = [];
  let hold: Promise<void> | undefined;
  let status = "playing";
  const f = fixture(async (action) => {
    calls.push(action);
    if (action.kind === "select") return { token, name: media.name };
    if (action.kind === "control") {
      await hold;
      if (action.command.kind === "pause") status = "paused";
    } else if (action.kind === "start") status = "playing";
    else return null;
    return { token, media: { ...media, status } };
  });
  const commands = () =>
    calls.flatMap<unknown>((action) =>
      action.kind === "control" ? [action.command] : action.kind === "start" ? ["start"] : [],
    );
  return { ...f, calls, commands, wait: (value?: Promise<void>) => (hold = value) };
}

it("performs video window input through the same admitted transport", async () => {
  const f = windowInput();
  try {
    await f.dvd.open("folder");
    f.calls.length = 0;
    await f.dvd.perform({ token, request: { kind: "play" } });
    expect(f.commands()).toEqual([]);
    await f.dvd.perform({ token, request: { kind: "pause" } });
    await f.dvd.perform({ token, request: { kind: "chapter", index: 2 } });
    await f.dvd.perform({ token, request: { kind: "navigate", direction: 3 } });
    await f.dvd.perform({ token, request: { kind: "play" } });
    expect(f.commands()).toEqual([
      { kind: "pause" },
      { kind: "chapter", index: 2 },
      { kind: "navigate", direction: 3 },
      "start",
    ]);
    await f.dvd.perform({ token, request: { kind: "volume", value: 0.25 } });
    expect(f.calls.at(-1)).toEqual({ kind: "volume", token, value: 0.25 });
  } finally {
    f.dispose();
  }
});

it("ignores input from a replaced disc, a refused account and malformed messages", async () => {
  const f = windowInput();
  try {
    await f.dvd.open("folder");
    f.calls.length = 0;
    for (const input of [
      { token: "f".repeat(32), request: { kind: "pause" } },
      { token, request: { kind: "stop" } },
      { token, request: { kind: "seek", position_ms: -1 } },
      { token, request: { kind: "volume", value: Number.NaN } },
      { token },
      null,
    ])
      await f.dvd.perform(input);
    expect(f.calls).toEqual([]);
    expect(f.dvd.error()).toBe("");
    f.setAllowed(false);
    f.calls.length = 0;
    await f.dvd.perform({ token, request: { kind: "pause" } });
    expect(f.commands()).toEqual([]);
  } finally {
    f.dispose();
  }
});

it("keeps only the newest position while an earlier command is running", async () => {
  const f = windowInput();
  try {
    await f.dvd.open("folder");
    await f.dvd.pause();
    f.calls.length = 0;
    let release!: () => void;
    f.wait(new Promise((done) => (release = done)));
    const first = f.dvd.perform({ token, request: { kind: "seek", position_ms: 10_000 } });
    await f.dvd.perform({ token, request: { kind: "seek", position_ms: 20_000 } });
    await f.dvd.perform({ token, request: { kind: "seek", position_ms: 30_000 } });
    release();
    await first;
    await vi.waitFor(() =>
      expect(f.commands()).toEqual([
        { kind: "seek", position_ms: 10_000 },
        { kind: "seek", position_ms: 30_000 },
      ]),
    );
  } finally {
    f.dispose();
  }
});

const folder = "00000000000000000000000000000004";
const bluray = {
  ...media,
  status: "idle",
  title: 0,
  programmes: [120000, 60000],
  unreadable: 0,
  audios: [{ id: 4352, label: "LPCM", language: "eng", multichannel: false }],
};
function discs(calls: DvdAction[]) {
  let state = bluray;
  return fixture(async (action) => {
    calls.push(action);
    if (action.kind === "sources")
      return [
        { id: "0".repeat(31) + "2", name: "Film.iso", kind: "iso", drive: null, ready: true },
        { id: folder, name: "Concert", kind: "bluray", drive: null, ready: true },
      ];
    if (action.kind === "select") return { token, sourceId: folder };
    if (action.kind === "start") state = { ...state, status: "playing" };
    if (action.kind === "control" && action.command.kind === "title")
      state = { ...state, title: action.command.index };
    return action.kind === "stop" ? null : { token, media: state };
  });
}
it("keeps DVD and Blu-ray sources apart and stops the disc when the view changes", async () => {
  const calls: DvdAction[] = [];
  const f = discs(calls);
  try {
    await f.dvd.refreshSources();
    expect(f.dvd.sources().map((row) => row.name)).toEqual(["Film.iso"]);
    await f.dvd.open("bluray");
    expect(f.dvd.mode()).toBe("bluray");
    expect(f.dvd.playing()).toBe(true);
    await vi.waitFor(() => expect(f.dvd.sources().map((row) => row.name)).toEqual(["Concert"]));
    expect(f.dvd.sourceId()).toBe(folder);
    await f.dvd.show("dvd");
    expect(calls).toContainEqual({ kind: "stop", token });
    expect(f.dvd.selection()).toBeUndefined();
    expect(f.dvd.sourceId()).toBe("0".repeat(31) + "2");
    await f.dvd.show("bluray");
    expect(f.dvd.sourceId()).toBe(folder);
    f.setOwner({ nativeSession: "2", account: { id: "other" } } as AccountSession);
    expect(f.dvd.sources()).toEqual([]);
    expect(f.dvd.sourceId()).toBe("");
  } finally {
    f.dispose();
  }
});
it("starts a Blu-ray at the programme chosen before playback", async () => {
  const calls: DvdAction[] = [];
  const f = discs(calls);
  try {
    await f.dvd.show("bluray");
    await f.dvd.refreshSources();
    await f.dvd.choose(folder);
    expect(f.dvd.selection()?.media.status).toBe("idle");
    calls.length = 0;
    await f.dvd.control({ kind: "title", index: 1 });
    expect(calls.map((call) => call.kind).filter((kind) => kind !== "configure")).toEqual([
      "start",
      "control",
    ]);
    expect(f.dvd.selection()?.media).toMatchObject({ status: "playing", title: 1 });
  } finally {
    f.dispose();
  }
});

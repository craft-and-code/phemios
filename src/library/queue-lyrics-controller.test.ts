import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createQueueLyrics } from "./queue-lyrics-controller";
import { requestAede } from "../platform/desktop";
import type { Job } from "./jobs";
import type { AccountSession } from "./server";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
const owner: AccountSession = {
  server: "http://127.0.0.1:8787",
  account: { id: "listener", username: "listener", role: "admin" },
};
it("continues sequential lyric acquisition after its presentation owner is disposed", async () => {
  let finish!: () => void, dispose!: () => void, hide!: () => void;
  const retained = new Set<string>(),
    jobs: Job[] = [];
  vi.mocked(requestAede).mockImplementation(async (path, query) =>
    path.endsWith("/status")
      ? { capabilities: ["fetch_track_lyrics"] }
      : {
          track: query?.track,
          lyrics: retained.has(String(query?.track))
            ? {
                source: "tag",
                synced: false,
                lines: [{ text: "Original fixture words", at_ms: null }],
              }
            : null,
        },
  );
  const start = vi.fn(async (_kind, ref: string) => {
    if (ref === "track:first")
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    retained.add(ref);
    const id = jobs.length + 1;
    jobs.push({ task_id: id, source: "server", kind: "lyrics", release: ref, status: "completed" });
    return id;
  });
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => [
        { reference: "track:first", title: "First" },
        { reference: "track:next", title: "Next" },
      ],
      sessionFor: () => owner,
      tasks: { start, jobs: () => jobs },
    });
  });
  createRoot((cleanup) => {
    hide = cleanup;
    job.busy();
  });
  try {
    const run = job.acquire();
    for (let i = 0; i < 12; i++) await Promise.resolve();
    expect(start).toHaveBeenCalledTimes(1);
    hide();
    expect(job.busy()).toBe(true);
    finish();
    await run;
    expect(start.mock.calls.map((call) => call[1])).toEqual(["track:first", "track:next"]);
    expect(job.busy()).toBe(false);
    expect(job.message()).toContain("2/2");
  } finally {
    dispose();
  }
});
it("stops a captured lyric batch when its account is replaced", async () => {
  let current: AccountSession | undefined = owner,
    dispose!: () => void;
  vi.mocked(requestAede).mockImplementation(async (path) =>
    path.endsWith("/status")
      ? { capabilities: ["fetch_track_lyrics"] }
      : { track: "track:first", lyrics: null },
  );
  const start = vi.fn(async () => {
    current = undefined;
    return 1;
  });
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => [
        { reference: "track:first", title: "First" },
        { reference: "track:next", title: "Next" },
      ],
      sessionFor: () => current,
      tasks: { start, jobs: () => [] },
    });
  });
  try {
    await job.acquire();
    expect(start).toHaveBeenCalledTimes(1);
  } finally {
    dispose();
  }
});

it("hides retained lyric errors as soon as their queue owner is replaced or logs out", async () => {
  let dispose!: () => void;
  const [session, setSession] = createSignal<AccountSession | undefined>(owner);
  vi.mocked(requestAede).mockRejectedValueOnce(new Error("Previous owner's private words"));
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => [{ reference: "track:first", title: "First" }],
      sessionFor: () => session(),
      tasks: { start: vi.fn(), jobs: () => [] },
    });
  });
  for (let i = 0; i < 10; i++) await Promise.resolve();
  expect(job.retained()?.error).toContain("private words");
  vi.mocked(requestAede).mockReturnValue(new Promise(() => {}));
  setSession({ ...owner, account: { ...owner.account, id: "replacement" } });
  expect(job.retained()).toBeUndefined();
  setSession(undefined);
  expect(job.retained()).toBeUndefined();
  dispose();
});
it("hides a completed batch's private-title feedback after its captured owner leaves", async () => {
  let dispose!: () => void;
  const [session, setSession] = createSignal<AccountSession | undefined>(owner);
  vi.mocked(requestAede).mockImplementation(async (path, query) =>
    path.endsWith("/status")
      ? { capabilities: ["fetch_track_lyrics"] }
      : { track: query?.track, lyrics: null },
  );
  const failure: Job = {
    task_id: 1,
    source: "server",
    kind: "lyrics",
    release: "track:first",
    status: "failed",
    error: { message: "Provider missing" },
  };
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => [{ reference: "track:first", title: "Private title" }],
      sessionFor: () => session(),
      tasks: { start: vi.fn(async () => 1), jobs: () => [failure] },
    });
  });
  await job.acquire();
  expect(job.message()).toContain("Private title");
  expect(job.failed()).toBe(true);
  setSession(undefined);
  expect(job.message()).toBe("");
  expect(job.failed()).toBe(false);
  dispose();
});

it("probes every queue occurrence and publishes confirmed availability before the batch finishes", async () => {
  let dispose!: () => void, finish!: () => void;
  const retained = new Set(["track:first"]),
    jobs: Job[] = [];
  vi.mocked(requestAede).mockImplementation(async (path, query) =>
    path.endsWith("/status")
      ? { capabilities: ["fetch_track_lyrics"] }
      : {
          track: query?.track,
          lyrics: retained.has(String(query?.track))
            ? {
                source: "tag",
                synced: false,
                lines: [{ text: "Fixture words", at_ms: null }],
              }
            : null,
        },
  );
  const start = vi.fn(async (_kind, reference: string) => {
    if (reference === "track:last")
      await new Promise<void>((resolve) => {
        finish = resolve;
      });
    retained.add(reference);
    const task_id = jobs.length + 1;
    jobs.push({
      task_id,
      source: "server",
      kind: "lyrics",
      release: reference,
      status: "completed",
    });
    return task_id;
  });
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () =>
        ["first", "next", "last"].map((name) => ({ reference: `track:${name}`, title: name })),
      sessionFor: () => owner,
      tasks: { start, jobs: () => jobs },
    });
  });
  try {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(job.available("track:first")).toBe(true);
    expect(job.available("track:next")).toBe(false);
    expect(job.available("track:last")).toBe(false);
    const run = job.acquire();
    for (let i = 0; i < 30; i++) await Promise.resolve();
    expect(start.mock.calls.map((call) => call[1])).toEqual(["track:next", "track:last"]);
    expect(job.available("track:next")).toBe(true);
    expect(job.busy()).toBe(true);
    finish();
    await run;
    expect(job.available("track:last")).toBe(true);
    expect(job.retained()?.complete).toBe(true);
  } finally {
    dispose();
  }
});

it("acquires one missing queue track and hides all availability on account replacement", async () => {
  let dispose!: () => void;
  const [session, setSession] = createSignal<AccountSession | undefined>(owner),
    retained = new Set<string>(),
    jobs: Job[] = [];
  vi.mocked(requestAede).mockImplementation(async (path, query) =>
    path.endsWith("/status")
      ? { capabilities: ["fetch_track_lyrics"] }
      : {
          track: query?.track,
          lyrics: retained.has(String(query?.track))
            ? {
                source: "tag",
                synced: false,
                lines: [{ text: "Words", at_ms: null }],
              }
            : null,
        },
  );
  const start = vi.fn(async (_kind, reference: string) => {
    retained.add(reference);
    jobs.push({
      task_id: 1,
      source: "server",
      kind: "lyrics",
      release: reference,
      status: "completed",
    });
    return 1;
  });
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => ["first", "next"].map((name) => ({ reference: `track:${name}`, title: name })),
      sessionFor: session,
      tasks: { start, jobs: () => jobs },
    });
  });
  try {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    await job.acquire("track:next");
    expect(start).toHaveBeenCalledExactlyOnceWith("lyrics", "track:next", false);
    expect(job.available("track:next")).toBe(true);
    vi.mocked(requestAede).mockReturnValue(new Promise(() => {}));
    setSession({ ...owner, account: { ...owner.account, id: "other" } });
    expect(job.available("track:next")).toBeUndefined();
    expect(job.retained()).toBeUndefined();
    setSession(undefined);
    expect(job.available("track:first")).toBeUndefined();
  } finally {
    dispose();
  }
});

it("retains the newer confirmed lyric result when an earlier missing probe completes late", async () => {
  let dispose!: () => void, finish!: (value: unknown) => void;
  let retained = false,
    reads = 0;
  const jobs: Job[] = [];
  vi.mocked(requestAede).mockImplementation(async (path, query) => {
    if (path.endsWith("/status")) return { capabilities: ["fetch_track_lyrics"] };
    if (++reads === 1)
      return await new Promise((resolve) => {
        finish = resolve;
      });
    return {
      track: query?.track,
      lyrics: retained
        ? { source: "tag", synced: false, lines: [{ text: "Confirmed new words", at_ms: null }] }
        : null,
    };
  });
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => [{ reference: "track:first", title: "First" }],
      sessionFor: () => owner,
      tasks: {
        start: vi.fn(async () => {
          retained = true;
          jobs.push({
            task_id: 1,
            source: "server",
            kind: "lyrics",
            release: "track:first",
            status: "completed",
          });
          return 1;
        }),
        jobs: () => jobs,
      },
    });
  });
  try {
    await job.acquire("track:first");
    expect(job.available("track:first")).toBe(true);
    finish({ track: "track:first", lyrics: null });
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(job.available("track:first")).toBe(true);
  } finally {
    dispose();
  }
});

it("keeps a captured batch's retained-word checks when its visible queue is replaced", async () => {
  let dispose!: () => void;
  const [queue, setQueue] = createSignal([{ reference: "track:first", title: "First" }]);
  let replace = false;
  vi.mocked(requestAede).mockImplementation(async (path, query) => {
    if (path.endsWith("/status")) {
      if (replace) setQueue([{ reference: "track:replacement", title: "Replacement" }]);
      return { capabilities: ["fetch_track_lyrics"] };
    }
    return {
      track: query?.track,
      lyrics: { source: "tag", synced: false, lines: [{ text: "Already retained", at_ms: null }] },
    };
  });
  const start = vi.fn(async () => {
    throw new Error("Unexpected retained-track acquisition");
  });
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({ queue, sessionFor: () => owner, tasks: { start, jobs: () => [] } });
  });
  try {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    replace = true;
    await job.acquire();
    expect(start).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});

it("refreshes only the completed track instead of re-probing every retained queue entry", async () => {
  let dispose!: () => void;
  const [jobs, setJobs] = createSignal<Job[]>([]),
    reads = new Map<string, number>(),
    retained = new Set<string>();
  vi.mocked(requestAede).mockImplementation(async (_path, query) => {
    const reference = String(query?.track);
    reads.set(reference, (reads.get(reference) ?? 0) + 1);
    return {
      track: reference,
      lyrics: retained.has(reference)
        ? { source: "tag", synced: false, lines: [{ text: "Confirmed words", at_ms: null }] }
        : null,
    };
  });
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () =>
        ["first", "next", "last"].map((name) => ({ reference: `track:${name}`, title: name })),
      sessionFor: () => owner,
      tasks: { start: vi.fn(), jobs },
    });
  });
  try {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect([...reads.values()]).toEqual([1, 1, 1]);
    retained.add("track:next");
    setJobs([
      { task_id: 1, source: "server", kind: "lyrics", release: "track:next", status: "completed" },
    ]);
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(job.available("track:next")).toBe(true);
    expect(reads.get("track:first")).toBe(1);
    expect(reads.get("track:last")).toBe(1);
    expect(reads.get("track:next")).toBe(2);
  } finally {
    dispose();
  }
});

it("cancels the captured server task even when Stop precedes its submission acknowledgement", async () => {
  let finish!: (id: number) => void, dispose!: () => void;
  vi.mocked(requestAede).mockImplementation(async (path, query) =>
    path.endsWith("/status")
      ? { capabilities: ["fetch_track_lyrics"] }
      : { track: query?.track, lyrics: null },
  );
  const cancel = vi.fn(async () => {}),
    start = vi.fn(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve;
        }),
    );
  const controller = createRoot((end) => {
    dispose = end;
    return createQueueLyrics({
      queue: () => [{ reference: "track:first", title: "First" }],
      sessionFor: () => owner,
      tasks: { jobs: () => [], start, cancel },
    });
  });
  const pending = controller.acquire("track:first");
  for (let i = 0; i < 30; i++) await Promise.resolve();
  expect(start).toHaveBeenCalledOnce();
  await controller.cancel();
  finish(81);
  await pending;
  expect(cancel).toHaveBeenCalledExactlyOnceWith(81, "server");
  expect(controller.busy()).toBe(false);
  dispose();
});

it("keeps an individual operation distinct from the bulk control and cancellable before admission", async () => {
  vi.mocked(requestAede).mockReturnValue(new Promise(() => {}));
  let dispose!: () => void;
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => [{ reference: "track:first", title: "First" }],
      sessionFor: () => owner,
      tasks: { start: vi.fn(), jobs: () => [] },
    });
  });
  void job.acquire("track:first");
  expect(job.busy()).toBe(true);
  expect(job.bulkBusy()).toBe(false);
  expect(job.trackBusy("track:first")).toBe(true);
  expect(job.trackBusy("track:other")).toBe(false);
  expect(job.bulkOperation()).toBe(false);
  await job.cancel();
  dispose();
});

it("does not revive private batch feedback after a logout and same-session return", async () => {
  let dispose!: () => void;
  const [session, setSession] = createSignal<AccountSession | undefined>(owner);
  vi.mocked(requestAede).mockImplementation(async (path, query) => {
    if (path.endsWith("/status")) throw Error("Private batch diagnostic");
    return { track: query?.track, lyrics: null };
  });
  const job = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => [{ reference: "track:first", title: "First" }],
      sessionFor: session,
      tasks: { start: vi.fn(), jobs: () => [] },
    });
  });
  try {
    await job.acquire();
    expect(job.message()).toContain("Private batch diagnostic");
    setSession(undefined);
    expect(job.message()).toBe("");
    setSession(owner);
    expect(job.message()).toBe("");
  } finally {
    dispose();
  }
});

it.each(["cancel", "logout-return", "dispose"] as const)(
  "stops capability enumeration after %s during the first source request",
  async (retire) => {
    let dispose!: () => void, finish!: (value: unknown) => void;
    const [session, setSession] = createSignal<AccountSession | undefined>(owner);
    const statusSources: unknown[] = [];
    vi.mocked(requestAede).mockImplementation(async (path, query, _method, _body, source) => {
      if (!path.endsWith("/status")) return { track: query?.track, lyrics: null };
      statusSources.push(source);
      if (statusSources.length === 1)
        return await new Promise((resolve) => {
          finish = resolve;
        });
      return { capabilities: ["fetch_track_lyrics"] };
    });
    const start = vi.fn();
    const job = createRoot((cleanup) => {
      dispose = cleanup;
      return createQueueLyrics({
        queue: () => [
          { reference: "track:@phemios/server/first", title: "First" },
          { reference: "track:@phemios/local/next", title: "Next" },
        ],
        sessionFor: session,
        tasks: { start, jobs: () => [] },
      });
    });
    try {
      const pending = job.acquire();
      expect(statusSources).toEqual(["server"]);
      if (retire === "cancel") await job.cancel();
      else if (retire === "dispose") dispose();
      else {
        setSession(undefined);
        setSession(owner);
      }
      finish({ capabilities: ["fetch_track_lyrics"] });
      await pending;
      expect(statusSources).toEqual(["server"]);
      expect(start).not.toHaveBeenCalled();
      if (retire !== "dispose") expect(job.busy()).toBe(false);
    } finally {
      dispose();
    }
  },
);

it.each(["same", "replacement", "logout-return", "disposed"] as const)(
  "scopes cancellation failures to their batch (replacement: %s)",
  async (mode) => {
    vi.useFakeTimers();
    let dispose!: () => void, rejectCancel!: (error: Error) => void;
    const [session, setSession] = createSignal<AccountSession | undefined>(owner);
    vi.mocked(requestAede).mockImplementation(async (path, query) =>
      path.endsWith("/status")
        ? { capabilities: ["fetch_track_lyrics"] }
        : { track: query?.track, lyrics: null },
    );
    const cancel = vi.fn(
      () =>
        new Promise<void>((_resolve, reject) => {
          rejectCancel = reject;
        }),
    );
    const job = createRoot((cleanup) => {
      dispose = cleanup;
      return createQueueLyrics({
        queue: () => [{ reference: "track:first", title: "First" }],
        sessionFor: session,
        tasks: { start: vi.fn(async () => 1), cancel, jobs: () => [] },
      });
    });
    try {
      const first = job.acquire();
      for (let i = 0; i < 30; i++) await Promise.resolve();
      const cancellation = job.cancel();
      expect(cancel).toHaveBeenCalledExactlyOnceWith(1, "server");
      await vi.advanceTimersByTimeAsync(300);
      await first;
      expect(job.busy()).toBe(false);
      if (mode === "replacement") {
        vi.mocked(requestAede).mockImplementation(async (path, query) => {
          if (path.endsWith("/status")) throw Error("Current batch diagnostic");
          return { track: query?.track, lyrics: null };
        });
        await job.acquire();
        expect(job.message()).toContain("Current batch diagnostic");
      }
      if (mode === "logout-return") {
        setSession(undefined);
        setSession(owner);
      } else if (mode === "disposed") dispose();
      rejectCancel(Error("Old cancellation diagnostic"));
      await cancellation;
      if (mode === "replacement") {
        expect(job.message()).toContain("Current batch diagnostic");
        expect(job.message()).not.toContain("Old cancellation diagnostic");
      } else if (mode === "same") {
        expect(job.message()).toContain("Old cancellation diagnostic");
        expect(job.failed()).toBe(true);
      } else {
        expect(job.message()).toBe("");
        expect(job.failed()).toBe(false);
      }
    } finally {
      dispose();
      vi.useRealTimers();
    }
  },
);

it("keeps an in-flight task and the following download alive when the invoking drawer is unmounted", async () => {
  vi.useFakeTimers();
  let dispose = () => {},
    hide = () => {};
  const retained = new Set<string>();
  const [jobs, setJobs] = createSignal<Job[]>([]);
  const [queue, setQueue] = createSignal([
    { reference: "track:first", title: "First" },
    { reference: "track:next", title: "Next" },
  ]);
  vi.mocked(requestAede).mockImplementation(async (path, query) =>
    path.endsWith("/status")
      ? { capabilities: ["fetch_track_lyrics"] }
      : {
          track: query?.track,
          lyrics: retained.has(String(query?.track))
            ? { source: "tag", synced: true, lines: [{ text: "Fixture", at_ms: 0 }] }
            : null,
        },
  );
  const cancel = vi.fn();
  const start = vi.fn(async (_kind, ref: string) => {
    const id = ref === "track:first" ? 1 : 2;
    if (id === 2) retained.add(ref);
    setJobs((v) => [
      ...v,
      {
        task_id: id,
        source: "server",
        kind: "lyrics",
        release: ref,
        status: id === 1 ? "running" : "completed",
      },
    ]);
    return id;
  });
  const controller = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({ queue, sessionFor: () => owner, tasks: { start, jobs, cancel } });
  });
  let run!: Promise<void>;
  createRoot((cleanup) => {
    hide = cleanup;
    run = controller.acquire();
  });
  try {
    for (let i = 0; i < 20; i++) await Promise.resolve();
    expect(start).toHaveBeenCalledOnce();
    hide();
    setQueue((rows) => rows.map((row) => ({ ...row })));
    expect(controller.busy()).toBe(true);
    retained.add("track:first");
    setJobs((rows) => rows.map((row) => ({ ...row, status: "completed" })));
    await vi.advanceTimersByTimeAsync(350);
    await run;
    expect(start.mock.calls.map((call) => call[1])).toEqual(["track:first", "track:next"]);
    expect(cancel).not.toHaveBeenCalled();
    expect(controller.busy()).toBe(false);
  } finally {
    dispose();
    vi.useRealTimers();
  }
});

it("retains pending lyric choices in the queue and submits only the selected version", async () => {
  let dispose!: () => void;
  const [jobs, setJobs] = createSignal<Job[]>([]);
  const versions = [{ id: 27, album: "Edition", duration_secs: 123 }];
  let written = false;
  vi.mocked(requestAede).mockImplementation(async (path, query) =>
    path.endsWith("/status")
      ? { capabilities: ["fetch_track_lyrics", "lyrics_versions"] }
      : {
          track: query?.track,
          lyrics: written
            ? {
                source: "sidecar",
                synced: true,
                lines: [{ text: "Fixture", at_ms: 1000 }],
              }
            : null,
        },
  );
  const start = vi.fn(async () => {
    setJobs([
      {
        task_id: 1,
        source: "server",
        kind: "lyrics",
        reference: "track:first",
        status: "completed",
        result: {
          exit_code: 0,
          stderr: "",
          output_truncated: false,
          stdout: "AEDE_LYRICS_RESULT " + JSON.stringify({ status: "choose", versions }),
        },
      },
    ]);
    return 1;
  });
  const chooseLyrics = vi.fn(async () => {
    written = true;
    setJobs((previous) => [
      ...previous,
      {
        task_id: 2,
        source: "server",
        kind: "lyrics",
        release: "track:first",
        status: "completed",
        result: {
          exit_code: 0,
          stderr: "",
          output_truncated: false,
          stdout: 'AEDE_LYRICS_RESULT {"status":"written","versions":[]}',
        },
      },
    ]);
    return 2;
  });
  const queue = createRoot((cleanup) => {
    dispose = cleanup;
    return createQueueLyrics({
      queue: () => [{ reference: "track:first", title: "First" }],
      sessionFor: () => owner,
      tasks: { start, chooseLyrics, jobs },
    });
  });
  try {
    await queue.acquire();
    expect(queue.message()).toContain("1 piste avec une version à choisir");
    const pending = queue.versions("track:first");
    expect(pending).toEqual(versions);
    expect(queue.versions("track:first")).toBe(pending);
    expect(queue.failed()).toBe(false);
    await queue.acquire();
    expect(start).toHaveBeenCalledOnce();
    await queue.acquire("track:first", 999);
    expect(chooseLyrics).not.toHaveBeenCalled();
    await queue.acquire("track:first", 27);
    expect(chooseLyrics).toHaveBeenCalledOnce();
    expect(chooseLyrics).toHaveBeenCalledWith("track:first", 27);
    expect(queue.available("track:first")).toBe(true);
    expect(queue.synced("track:first")).toBe(true);
    expect(queue.versions("track:first")).toBeUndefined();
  } finally {
    dispose();
  }
});

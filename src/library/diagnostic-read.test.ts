import { aedeAvailability } from "./aede-availability";
import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createDiagnosticRead } from "./diagnostic-read";
import { parseDoctor } from "./doctor";
import { parseStatistics, statisticsReader } from "./statistics";
import {
  diagnosticOwner,
  diagnosticDoctor,
  diagnosticStatistics,
} from "./diagnostic-read-test-fixtures";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
function deferred() {
  let resolve!: (value: unknown) => void, reject!: (failure: Error) => void;
  const promise = new Promise<unknown>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
it.each([
  {
    name: "statistics",
    fixture: diagnosticStatistics,
    parse: (raw: unknown) => parseStatistics(raw, 0),
  },
  { name: "doctor", fixture: diagnosticDoctor, parse: (raw: unknown) => parseDoctor(raw, 0) },
])(
  "keeps $name network and validation errors local and allows an explicit retry",
  async ({ fixture, parse }) => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new Error("Unavailable"))
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce(fixture());
    let dispose!: () => void;
    const read = createRoot((cleanup) => {
      dispose = cleanup;
      return createDiagnosticRead(
        () => ({ session: diagnosticOwner("local"), source: "local" }),
        async () => parse(await request()),
      );
    });
    try {
      await settle();
      expect(() => read.current()).not.toThrow();
      expect(read.current()).toBeUndefined();
      expect(read.error()).toContain("Unavailable");
      expect(read.loading()).toBe(false);
      await read.refetch();
      await settle();
      expect(() => read.current()).not.toThrow();
      expect(read.current()).toBeUndefined();
      expect(read.error()).toContain("invalide");
      await read.refetch();
      await settle();
      expect(read.current()).toEqual(fixture());
      expect(read.error()).toBe("");
      expect(request).toHaveBeenCalledTimes(3);
    } finally {
      dispose();
    }
  },
);
it("hides previous source values and ignores late old-source success and failures", async () => {
  for (const fails of [false, true]) {
    const old = deferred(),
      next = deferred();
    const firstOwner = diagnosticOwner("local");
    let dispose!: () => void;
    const [owner, setOwner] = createSignal<AccountSession | undefined>(firstOwner);
    const [source, setSource] = createSignal<SourceId>("local");
    const request = vi
      .fn()
      .mockResolvedValueOnce(diagnosticStatistics(0, 2))
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(next.promise);
    const read = createRoot((cleanup) => {
      dispose = cleanup;
      return createDiagnosticRead(
        () => (owner() ? { session: owner(), source: source() } : false),
        async (key) => parseStatistics(await request(key.source), 0),
      );
    });
    try {
      await settle();
      expect(read.current()?.albums).toBe(2);
      setSource("server");
      expect(read.current()).toBeUndefined();
      expect(read.error()).toBe("");
      expect(read.loading()).toBe(true);
      setOwner(diagnosticOwner("replacement"));
      next.resolve(diagnosticStatistics(0, 7));
      await settle();
      if (fails) old.reject(new Error("Old source unavailable"));
      else old.resolve(diagnosticStatistics(0, 99));
      await settle();
      expect(read.current()?.albums).toBe(7);
      expect(read.error()).toBe("");
      expect(request.mock.calls.map(([source]) => source)).toEqual(["local", "server", "server"]);
      setOwner(undefined);
      expect(read.current()).toBeUndefined();
      expect(read.error()).toBe("");
      expect(read.loading()).toBe(false);
    } finally {
      dispose();
    }
  }
});
it("keeps failed ranking pages local and retries the evicted statistics cache entry", async () => {
  const request = vi
    .fn()
    .mockResolvedValueOnce(diagnosticStatistics())
    .mockRejectedValueOnce(new Error("Page unavailable"))
    .mockResolvedValueOnce(diagnosticStatistics(50));
  const shared = statisticsReader(request);
  const [offset, setOffset] = createSignal(0);
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(
      () => ({ offset: offset(), read: shared }),
      (key) => key.read(key.offset),
    );
  });
  try {
    await settle();
    expect(read.current()?.top.artists.items[0]?.name).toBe("Fixture 0");
    setOffset(50);
    await settle();
    expect(() => read.current()).not.toThrow();
    expect(read.current()).toBeUndefined();
    expect(read.error()).toContain("Page unavailable");
    await read.refetch();
    await settle();
    expect(read.current()?.top.artists.items[0]?.name).toBe("Fixture 50");
    expect(read.error()).toBe("");
    expect(request.mock.calls).toEqual([[0], [50], [50]]);
  } finally {
    dispose();
  }
});
it("never admits a diagnostic read after disposal", async () => {
  const response = deferred();
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(
      () => ({ source: "local" }),
      async () => parseDoctor(await response.promise, 0),
    );
  });
  dispose();
  response.resolve(diagnosticDoctor());
  await settle();
  expect(read.current()).toBeUndefined();
  expect(read.error()).toBe("");
  expect(read.loading()).toBe(false);
});
it("cancels refresh admission, keeps confirmed values and refuses overlapping retries", async () => {
  const late = deferred();
  const request = vi
    .fn()
    .mockResolvedValueOnce(7)
    .mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce(9);
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(() => ({ source: "local" }), request);
  });
  try {
    await settle();
    expect(read.current()).toBe(7);
    const pending = read.refetch();
    await settle();
    expect(read.loading()).toBe(true);
    read.cancel();
    expect(read.loading()).toBe(false);
    expect(read.pending()).toBe(true);
    await read.refetch();
    expect(request).toHaveBeenCalledTimes(2);
    late.resolve(99);
    await pending;
    await settle();
    expect(read.current()).toBe(7);
    expect(read.pending()).toBe(false);
    await read.refetch();
    await settle();
    expect(read.current()).toBe(9);
  } finally {
    dispose();
  }
});
it("cancellation retires initial errors without admitting a late rejected response", async () => {
  const late = deferred();
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(
      () => ({ source: "local" }),
      () => late.promise,
    );
  });
  try {
    await settle();
    read.cancel();
    late.reject(new Error("Cancelled response"));
    await settle();
    expect(read.current()).toBeUndefined();
    expect(read.error()).toBe("");
    expect(read.loading()).toBe(false);
  } finally {
    dispose();
  }
});

it("recovers a failed current diagnostic read but does not restart an explicitly cancelled retry", async () => {
  const late = deferred();
  const request = vi
    .fn()
    .mockRejectedValueOnce(new Error("Impossible de joindre Aède."))
    .mockReturnValueOnce(late.promise)
    .mockResolvedValueOnce(9);
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(() => ({ source: "server" }), request);
  });
  const recover = () => {
    aedeAvailability.failure("server", "diagnostic-fixture", "Impossible de joindre Aède.");
    aedeAvailability.success("server", "diagnostic-fixture");
  };
  try {
    aedeAvailability.owner("server", "diagnostic-fixture");
    await settle();
    expect(read.error()).toBe("Impossible de joindre Aède.");
    recover();
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    read.cancel();
    late.resolve(7);
    await settle();
    expect(read.current()).toBeUndefined();
    recover();
    await settle();
    expect(request).toHaveBeenCalledTimes(2);
    await read.refetch();
    expect(read.current()).toBe(9);
  } finally {
    dispose();
    aedeAvailability.owner("server");
  }
});

it("refreshes after a confirmed write even if the previous read is still pending", async () => {
  const beforeWrite = deferred();
  const request = vi.fn().mockReturnValueOnce(beforeWrite.promise).mockResolvedValueOnce(9);
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(() => ({ source: "local" }), request);
  });
  try {
    await settle();
    await read.refetchAfterWrite();
    expect(read.current()).toBe(9);
    beforeWrite.resolve(7);
    await settle();
    expect(read.current()).toBe(9);
  } finally {
    dispose();
  }
});

it("keeps the acknowledged write if a preceding read fails or the login changes", async () => {
  const first = { source: "local" },
    next = { source: "server" };
  const late = deferred();
  const request = vi.fn().mockReturnValueOnce(late.promise).mockResolvedValueOnce(12);
  const [scope, setScope] = createSignal(first);
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(scope, request);
  });
  try {
    await settle();
    read.acceptWrite(first, 9);
    late.reject(new Error("Aède est occupé."));
    await settle();
    expect(read.current()).toBe(9);
    expect(read.error()).toBe("");
    expect(request).toHaveBeenCalledTimes(1);
    setScope(next);
    read.acceptWrite(first, 11);
    await settle();
    expect(read.current()).toBe(12);
  } finally {
    dispose();
  }
});

it("retains a confirmed integrity report during a failed refresh for the same owner only", async () => {
  const refresh = deferred();
  const first = { owner: "alice", kind: "file" },
    next = { owner: "bob", kind: "file" };
  const [scope, setScope] = createSignal(first);
  const request = vi
    .fn()
    .mockResolvedValueOnce("old report")
    .mockReturnValueOnce(refresh.promise)
    .mockRejectedValueOnce(new Error("not available"));
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(scope, request, { retainOnError: true });
  });
  try {
    await settle();
    const retry = read.refetchAfterWrite();
    expect(read.current()).toBe("old report");
    refresh.reject(new Error("store busy"));
    await retry;
    expect(read.current()).toBe("old report");
    expect(read.error()).toBe("store busy");
    setScope(next);
    expect(read.current()).toBeUndefined();
    await settle();
    expect(read.current()).toBeUndefined();
  } finally {
    dispose();
  }
});

it("keeps the current page through a catalogue publication and clears it when the window changes", async () => {
  const refresh = deferred();
  const [scope, setScope] = createSignal({ window: "account:tracks:50", revision: 1 });
  const request = vi
    .fn()
    .mockResolvedValueOnce("page 2")
    .mockReturnValueOnce(refresh.promise)
    .mockResolvedValueOnce("another page");
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createDiagnosticRead(scope, request, { retainWithin: (key) => key.window });
  });
  try {
    await settle();
    expect(read.current()).toBe("page 2");
    setScope({ ...scope(), revision: 2 });
    expect(read.loading()).toBe(true);
    expect(read.current()).toBe("page 2");
    refresh.resolve("page 2 updated");
    await settle();
    expect(read.current()).toBe("page 2 updated");
    setScope({ window: "another account:tracks:50", revision: 2 });
    expect(read.current()).toBeUndefined();
    await settle();
    expect(read.current()).toBe("another page");
  } finally {
    dispose();
  }
});

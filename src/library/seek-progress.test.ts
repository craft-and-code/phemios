import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createSeekProgress, createSeekVisualState } from "./seek-progress";
import { type PlaybackState, idlePlayback } from "./playback-state";
it("keeps the chosen position until its native ticket is applied and coalesces fast requests", async () => {
  await createRoot(async (dispose) => {
    const [state, setState] = createSignal({
      ...idlePlayback,
      status: "playing" as const,
      reference: "track:one",
      duration_ms: 10000,
    });
    let resolve!: (v: unknown) => void;
    const send = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (resolve = r)))
      .mockResolvedValue({ seek_id: 2 });
    const progress = createSeekProgress(state, send, () => {});
    const first = progress.seek(4000);
    await progress.seek(5000);
    await progress.seek(6000);
    setState((s) => ({ ...s, position_ms: 1000 }));
    expect(progress.position()).toBe(6000);
    resolve({ seek_id: 1 });
    await first;
    expect(send.mock.calls.map((c) => c[0])).toEqual([4000, 6000]);
    setState((s) => ({ ...s, seek_id: 1, position_ms: 4000 }));
    expect(progress.position()).toBe(6000);
    setState((s) => ({ ...s, seek_id: 2, position_ms: 6100 }));
    expect(progress.position()).toBe(6100);
    const late = progress.seek(7000);
    progress.reset();
    await late;
    expect(progress.position()).toBe(6100);
    dispose();
  });
});
it("keeps a drag preview across clock updates and drops it when the track changes", () => {
  createRoot((dispose) => {
    const [state, setState] = createSignal({
      ...idlePlayback,
      status: "playing" as const,
      reference: "track:one",
      duration_ms: 10000,
    });
    const progress = createSeekProgress(
      state,
      async () => ({ seek_id: 1 }),
      () => {},
    );
    progress.preview(7000);
    setState((s) => ({ ...s, position_ms: 1100 }));
    expect(progress.position()).toBe(7000);
    progress.clearPreview();
    expect(progress.position()).toBe(1100);
    progress.preview(5000);
    setState((s) => ({ ...s, reference: "track:two", position_ms: 0 }));
    expect(progress.position()).toBe(0);
    dispose();
  });
});
it("cannot let a late seek from a reset session overwrite its replacement", async () => {
  await createRoot(async (dispose) => {
    const [state, setState] = createSignal({
      ...idlePlayback,
      status: "playing" as const,
      reference: "track:one",
      duration_ms: 10000,
    });
    let old!: (v: unknown) => void;
    const send = vi
      .fn()
      .mockImplementationOnce(() => new Promise((r) => (old = r)))
      .mockResolvedValue({ seek_id: 2 });
    const progress = createSeekProgress(state, send, () => {});
    const held = progress.seek(4000);
    progress.reset();
    setState((s) => ({ ...s, reference: "track:two", position_ms: 0 }));
    await progress.seek(7000);
    old({ seek_id: 1 });
    await held;
    expect(progress.position()).toBe(7000);
    setState((s) => ({ ...s, seek_id: 2, position_ms: 7100 }));
    expect(progress.position()).toBe(7100);
    dispose();
  });
});
it("reports a refused seek and restores the confirmed clock", async () => {
  await createRoot(async (dispose) => {
    const error = vi.fn(),
      state = {
        ...idlePlayback,
        status: "paused" as const,
        reference: "track:one",
        position_ms: 1234,
        duration_ms: 10000,
      };
    const progress = createSeekProgress(
      () => state,
      async () => {
        throw new Error("refused");
      },
      error,
    );
    await progress.seek(5000);
    expect(progress.position()).toBe(1234);
    expect(progress.pending()).toBe(false);
    expect(error).toHaveBeenCalledWith("refused");
    dispose();
  });
});
it.each([
  { reference: "track:two", index: 1, queue_id: 0 },
  { reference: "track:one", index: 1, queue_id: 0 },
  { reference: "track:one", index: 0, queue_id: 1 },
])(
  "does not lose a new occurrence seek behind an unfinished previous request: %j",
  async (next) => {
    await createRoot(async (dispose) => {
      const [state, setState] = createSignal({
        ...idlePlayback,
        status: "playing" as const,
        reference: "track:one",
        duration_ms: 10000,
      });
      let finish!: (value: unknown) => void;
      const send = vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        )
        .mockResolvedValue({ seek_id: 2 });
      const progress = createSeekProgress(state, send, () => {});
      const previous = progress.seek(4000);
      setState((value) => ({ ...value, ...next }));
      await progress.seek(7000);
      expect(send.mock.calls.map((call) => call[0])).toEqual([4000, 7000]);
      finish({ seek_id: 1 });
      await previous;
      expect(progress.position()).toBe(7000);
      setState((value) => ({ ...value, seek_id: 2, position_ms: 7100 }));
      expect(progress.position()).toBe(7100);
      dispose();
    });
  },
);

it.each([
  ["ended", false],
  ["ended", true],
  ["error", false],
  ["error", true],
  ["idle", false],
  ["idle", true],
] as const)(
  "retires queued seeks when the occurrence becomes %s (late rejection: %s)",
  async (status, rejected) => {
    await createRoot(async (dispose) => {
      const [state, setState] = createSignal<PlaybackState>({
        ...idlePlayback,
        status: "playing",
        reference: "track:one",
        duration_ms: 10000,
      });
      let finish!: (value: unknown) => void;
      let reject!: (error: Error) => void;
      const send = vi
        .fn()
        .mockImplementationOnce(
          () =>
            new Promise((resolve, fail) => {
              finish = resolve;
              reject = fail;
            }),
        )
        .mockResolvedValue({ seek_id: 2 });
      const failure = vi.fn();
      const progress = createSeekProgress(state, send, failure);
      const first = progress.seek(4000);
      await progress.seek(6000);
      setState((value) => ({ ...value, status, position_ms: 10000 }));
      if (rejected) reject(new Error("retired seek failed"));
      else finish({ seek_id: 1 });
      await first;
      await progress.seek(5000);
      expect(send.mock.calls.map((call) => call[0])).toEqual([4000]);
      expect(progress.pending()).toBe(false);
      expect(progress.position()).toBe(10000);
      expect(failure).not.toHaveBeenCalled();
      dispose();
    });
  },
);

it.each([false, true])(
  "keeps the latest queued seek after an older refusal (latest refused: %s)",
  async (latestRefused) => {
    await createRoot(async (dispose) => {
      const [state, setState] = createSignal({
        ...idlePlayback,
        status: "playing" as const,
        reference: "track:one",
        position_ms: 1234,
        duration_ms: 10000,
      });
      let refuse!: (error: Error) => void;
      const send = vi.fn().mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            refuse = reject;
          }),
      );
      if (latestRefused) send.mockRejectedValue(new Error("latest seek refused"));
      else send.mockResolvedValue({ seek_id: 2 });
      const failure = vi.fn();
      const progress = createSeekProgress(state, send, failure);
      const initial = progress.seek(4000);
      await progress.seek(6000);
      await progress.seek(7000);
      refuse(new Error("Lecteur occupé, réessayez."));
      await initial;
      expect(send.mock.calls.map(([position]) => position)).toEqual([4000, 7000]);
      if (latestRefused) {
        expect(failure).toHaveBeenCalledExactlyOnceWith("latest seek refused");
        expect(progress.pending()).toBe(false);
        expect(progress.position()).toBe(1234);
      } else {
        expect(failure).not.toHaveBeenCalled();
        expect(progress.pending()).toBe(true);
        expect(progress.position()).toBe(7000);
        setState((value) => ({ ...value, position_ms: 7100, seek_id: 2 }));
        expect(progress.pending()).toBe(false);
        expect(progress.position()).toBe(7100);
      }
      dispose();
    });
  },
);

it("stops queued seeks when the native acknowledgement cannot confirm any seek ticket", async () => {
  await createRoot(async (dispose) => {
    const state = {
      ...idlePlayback,
      status: "playing" as const,
      reference: "track:one",
      position_ms: 1234,
      duration_ms: 10000,
    };
    let finish!: (reply: unknown) => void;
    const send = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue({ seek_id: 2 });
    const failure = vi.fn();
    const progress = createSeekProgress(() => state, send, failure);
    const first = progress.seek(4000);
    await progress.seek(7000);
    finish({});
    await first;
    expect(send).toHaveBeenCalledExactlyOnceWith(4000);
    expect(failure).toHaveBeenCalledExactlyOnceWith(
      "Déplacement non confirmé ; mettez à jour puis redémarrez Phémios.",
    );
    expect(progress.pending()).toBe(false);
    expect(progress.position()).toBe(1234);
    dispose();
  });
});

it("keeps the last admitted seek for persistence while a later choice is pending or refused", async () => {
  await createRoot(async (dispose) => {
    try {
      const [state, setState] = createSignal<PlaybackState>({
        ...idlePlayback,
        status: "paused",
        reference: "track:one",
        duration_ms: 10000,
        position_ms: 1000,
      });
      let reject!: (error: Error) => void;
      const send = vi
        .fn()
        .mockResolvedValueOnce({ seek_id: 1 })
        .mockImplementationOnce(
          () =>
            new Promise((_resolve, fail) => {
              reject = fail;
            }),
        );
      const progress = createSeekProgress(state, send, () => {});
      await progress.seek(4000);
      expect(progress.committedPosition()).toBe(4000);
      const next = progress.seek(7000);
      expect(progress.position()).toBe(7000);
      expect(progress.committedPosition()).toBe(4000);
      reject(Error("refused"));
      await next;
      expect(progress.committedPosition()).toBe(4000);
      expect(progress.position()).toBe(4000);
      setState({ ...state(), seek_id: 1, position_ms: 4100 });
      expect(progress.committedPosition()).toBe(4100);
      expect(progress.position()).toBe(4100);
    } finally {
      dispose();
    }
  });
});

it.each(["playing", "paused"] as const)(
  "holds only the same %s occurrence during an explicit seek",
  (status) => {
    createRoot((dispose) => {
      const original: PlaybackState = {
        ...idlePlayback,
        status,
        reference: "track:a",
        ppm_levels: [0.1, 0.3],
      };
      const [state, setState] = createSignal(original);
      const [seeking, setSeeking] = createSignal(false);
      const visual = createSeekVisualState(state, seeking);
      const buffering: PlaybackState = {
        ...idlePlayback,
        reference: original.reference,
        status: "connecting",
        position_ms: 4500,
      };
      setSeeking(true);
      setState(buffering);
      expect(visual()).toBe(original);
      expect(state().position_ms).toBe(4500);
      setState({ ...buffering, seek_id: 2 });
      expect(visual()).toBe(original);
      setState({ ...original, position_ms: 4500, ppm_levels: [0.3, 0.2] });
      expect(visual()).toBe(state());
      for (const change of [
        { reference: "track:b" },
        { index: 1 },
        { queue_id: 2 },
        { device: "other" },
        { policy: "bit-perfect" as const },
        { source: "cd" as const },
        { transport: "dop" as const },
        ...(["idle", "ended", "error"] as const).map((status) => ({ status })),
      ]) {
        setState(original);
        setState({ ...buffering, ...change });
        expect(visual()).toBe(state());
      }
      setState(original);
      setState(buffering);
      setSeeking(false);
      expect(visual()).toBe(buffering);
      setState(original);
      setState(buffering);
      expect(visual()).toBe(buffering);
      dispose();
    });
  },
);

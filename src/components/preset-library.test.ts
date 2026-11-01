import { createMemo, createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createPresetLibrary } from "../../packages/ui/preset-library";
const listed = {
  version: 1,
  revision: 3,
  presets: [{ id: "user-1", name: "Desk", readonly: false }],
};
it("a newer profile retires an older pending preset application", async () => {
  await createRoot(async (dispose) => {
    const [value, setValue] = createSignal("initial");
    let resolve!: (reply: string) => void;
    const call = vi.fn(async (request: string) => {
      if ((JSON.parse(request) as { action: string }).action === "list")
        return JSON.stringify(listed);
      return new Promise<string>((done) => {
        resolve = done;
      });
    });
    const commit = vi.fn();
    const controller = createPresetLibrary({
      get value() {
        return value();
      },
      call,
      read: async () => "{}",
      commit,
    });
    try {
      await controller.refresh();
      controller.setSelected("user-1");
      const pending = controller.run(async () => ({ action: "profile", id: "user-1" }), true);
      await Promise.resolve();
      setValue("newer manual profile");
      resolve(JSON.stringify({ ...listed, profile: { newer: false } }));
      await pending;
      expect(commit).not.toHaveBeenCalled();
      expect(controller.busy()).toBe(false);
    } finally {
      dispose();
    }
  });
});
it("library errors retain the current list and applying a preset uses the complete opaque document", async () => {
  await createRoot(async (dispose) => {
    const profile = { version: 1, impulse: { samples: [0.5, 0.25] }, future: "opaque" };
    const call = vi.fn(async (request: string) =>
      JSON.stringify({
        ...listed,
        ...((JSON.parse(request) as { action: string }).action === "profile" ? { profile } : {}),
      }),
    );
    const commit = vi.fn();
    const controller = createPresetLibrary({ call, read: async () => "{}", commit });
    try {
      await controller.refresh();
      controller.setSelected("user-1");
      await controller.run(async () => ({ action: "profile", id: "user-1" }), true);
      expect(JSON.parse(commit.mock.calls[0]?.[0] as string)).toEqual(profile);
      call.mockRejectedValueOnce(Error("Library changed; refresh"));
      await controller.action("delete");
      expect(controller.snapshot()).toMatchObject(listed);
      expect(controller.error()).toContain("Library changed");
    } finally {
      dispose();
    }
  });
});

it("unrelated telemetry retains a pending preset operation in the same context", async () => {
  await createRoot(async (dispose) => {
    const [telemetry, setTelemetry] = createSignal(0);
    const context = createMemo(() => ({ value: "same", disabled: false, telemetry: telemetry() }));
    let finish!: (reply: string) => void;
    const commit = vi.fn();
    const controller = createPresetLibrary({
      get value() {
        return context().value;
      },
      get disabled() {
        return context().disabled;
      },
      call: () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
      read: async () => "{}",
      commit,
    });
    try {
      await Promise.resolve();
      const pending = controller.run(async () => ({ action: "profile", id: "user-1" }), true);
      await Promise.resolve();
      setTelemetry(1);
      finish(JSON.stringify({ ...listed, profile: { version: 1 } }));
      await pending;
      expect(commit).toHaveBeenCalledOnce();
    } finally {
      dispose();
    }
  });
});

it("a changed host context retires a preset reply before a rendering notification", async () => {
  await createRoot(async (dispose) => {
    let context = {};
    let finish!: (reply: string) => void;
    const commit = vi.fn();
    const model = createPresetLibrary({
      get value() {
        return context;
      },
      call: () =>
        new Promise<string>((resolve) => {
          finish = resolve;
        }),
      read: async () => "{}",
      commit,
    });
    try {
      await Promise.resolve();
      const applying = model.run(async () => ({ action: "profile", id: "flat" }), true);
      await Promise.resolve();
      context = {};
      finish(JSON.stringify({ ...listed, profile: { version: 1 } }));
      await applying;
      expect(commit).not.toHaveBeenCalled();
      expect(model.snapshot().presets).toEqual([]);
      expect(model.busy()).toBe(false);
    } finally {
      dispose();
    }
  });
});

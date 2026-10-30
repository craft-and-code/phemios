import { createRoot, createSignal } from "solid-js";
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

import { batch, createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createHomeProfile } from "./profile";
import { defaultHomeSettings } from "./settings";
const settle = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};

it("persists a built-in medallion and replaces either avatar source with the next choice", async () => {
  const photo = "https://images.example/profile.jpg";
  let dispose!: () => void;
  let saved = JSON.stringify({ ...defaultHomeSettings(), avatarUrl: photo });
  const profile = createRoot((end) => {
    dispose = end;
    return createHomeProfile({
      identity: () => "account",
      read: () => saved,
      write: (value) => (saved = JSON.stringify(value)),
      encode: async () => photo,
    });
  });
  try {
    await settle();
    expect(profile.setAvatar({ avatarInstrument: "sax" })).toBe(true);
    expect(JSON.parse(saved)).toEqual({ ...defaultHomeSettings(), avatarInstrument: "sax" });
    profile.reload();
    expect(profile.value().avatarInstrument).toBe("sax");
    await profile.avatar({} as File);
    expect(JSON.parse(saved)).toEqual({ ...defaultHomeSettings(), avatarUrl: photo });
    expect(profile.setAvatar({ avatarInstrument: "violin" })).toBe(true);
    expect(profile.setAvatar({ avatarUrl: photo })).toBe(true);
    expect(profile.value().avatarInstrument).toBeUndefined();
    expect(profile.setAvatar({})).toBe(true);
    expect(JSON.parse(saved)).toEqual(defaultHomeSettings());
  } finally {
    dispose();
  }
});
it("keeps confirmed Home settings after a refused local store write", async () => {
  let dispose!: () => void;
  const write = vi.fn(() => {
    throw Error("quota");
  });
  const owner = {};
  const profile = createRoot((end) => {
    dispose = end;
    return createHomeProfile({
      identity: () => owner,
      read: () => null,
      write,
      encode: async () => "",
    });
  });
  try {
    await settle();
    expect(profile.update((value) => ({ ...value, limits: { ...value.limits, albums: 25 } }))).toBe(
      false,
    );
    expect(profile.value().limits.albums).toBe(10);
    expect(profile.error()).toBe("quota");
  } finally {
    dispose();
  }
});
it("never overwrites malformed saved bytes when a user tries to edit the layout", async () => {
  let dispose!: () => void;
  const write = vi.fn(),
    owner = {};
  const profile = createRoot((end) => {
    dispose = end;
    return createHomeProfile({
      identity: () => owner,
      read: () => '{"version":2}',
      write,
      encode: async () => "",
    });
  });
  try {
    await settle();
    expect(profile.error()).not.toBe("");
    expect(profile.update((value) => ({ ...value, layout: [] }))).toBe(false);
    expect(write).not.toHaveBeenCalled();
  } finally {
    dispose();
  }
});
it("retires a file decoder after an identical account is replaced and clears the former avatar", async () => {
  let dispose!: () => void, finish!: (value: string) => void;
  const write = vi.fn(),
    first = {};
  const host = createRoot((end) => {
    dispose = end;
    const [identity, setIdentity] = createSignal<object>(first);
    const profile = createHomeProfile({
      identity,
      read: () =>
        identity() === first
          ? JSON.stringify({
              ...defaultHomeSettings(),
              avatarUrl: "https://images.example/alice.jpg",
            })
          : null,
      write,
      encode: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
    return { profile, setIdentity };
  });
  try {
    await settle();
    const pending = host.profile.avatar({} as File);
    expect(host.profile.busy()).toBe(true);
    host.setIdentity({});
    await settle();
    expect(host.profile.value().avatarUrl).toBeUndefined();
    finish("https://images.example/retired.jpg");
    await pending;
    expect(write).not.toHaveBeenCalled();
    expect(host.profile.busy()).toBe(false);
  } finally {
    dispose();
  }
});
it("merges a current file result with profile changes loaded while decoding", async () => {
  let dispose!: () => void, finish!: (value: string) => void;
  let raw: string | null = null;
  const owner = {},
    write = vi.fn();
  const profile = createRoot((end) => {
    dispose = end;
    return createHomeProfile({
      identity: () => owner,
      read: () => raw,
      write,
      encode: () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    });
  });
  try {
    await settle();
    const pending = profile.avatar({} as File);
    raw = JSON.stringify({
      ...defaultHomeSettings(),
      limits: { albums: 50, tracks: 10, artists: 20 },
    });
    profile.reload();
    finish("https://images.example/new.jpg");
    await pending;
    expect(profile.value().limits.albums).toBe(50);
    expect(profile.value().avatarUrl).toBe("https://images.example/new.jpg");
    expect(write).toHaveBeenCalledOnce();
  } finally {
    dispose();
  }
});

it("refuses an old projection even before a batched owner transition reaches its reload effect", async () => {
  let dispose!: () => void;
  const write = vi.fn();
  const host = createRoot((end) => {
    dispose = end;
    const [identity, setIdentity] = createSignal<object>({});
    return {
      setIdentity,
      profile: createHomeProfile({ identity, read: () => null, write, encode: async () => "" }),
    };
  });
  try {
    await settle();
    batch(() => {
      host.setIdentity({});
      expect(
        host.profile.update((value) => ({ ...value, limits: { ...value.limits, albums: 50 } })),
      ).toBe(false);
    });
    expect(write).not.toHaveBeenCalled();
    expect(host.profile.value().limits.albums).toBe(10);
  } finally {
    dispose();
  }
});

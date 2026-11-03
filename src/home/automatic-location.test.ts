import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import { createHomeLocation } from "./automatic-location";
import type { HomeWeatherLocation } from "./weather-location";
const settle = async () => {
  for (let i = 0; i < 16; i++) await Promise.resolve();
};
it("waits for loaded visible preferences, asks once, and retains the permission failure for city fallback", async () => {
  const locate = vi.fn(async () => {
    throw Error("Permission refusée");
  });
  let dispose!: () => void;
  const host = createRoot((end) => {
    dispose = end;
    const [ready, setReady] = createSignal(false),
      [enabled, setEnabled] = createSignal(false);
    const identity = {};
    return {
      setReady,
      setEnabled,
      view: createHomeLocation({
        identity: () => identity,
        ready,
        enabled,
        location: () => undefined,
        choose: () => true,
        locate,
      }),
    };
  });
  try {
    await settle();
    expect(locate).not.toHaveBeenCalled();
    host.setReady(true);
    await settle();
    expect(locate).not.toHaveBeenCalled();
    host.setEnabled(true);
    await settle();
    expect(locate).toHaveBeenCalledOnce();
    expect(host.view.error()).toBe("Permission refusée");
    host.setEnabled(false);
    host.setEnabled(true);
    await settle();
    expect(locate).toHaveBeenCalledOnce();
    await host.view.locate();
    expect(locate).toHaveBeenCalledTimes(2);
  } finally {
    dispose();
  }
});
it("uses a saved city without requesting location and ignores delayed retired-owner coordinates", async () => {
  const finishes: ((value: HomeWeatherLocation) => void)[] = [];
  let dispose!: () => void;
  const locate = vi.fn(
    (_signal?: AbortSignal) => new Promise<HomeWeatherLocation>((done) => finishes.push(done)),
  );
  const choose = vi.fn(() => true);
  const host = createRoot((end) => {
    dispose = end;
    const [identity, setIdentity] = createSignal<object>({}),
      [location, setLocation] = createSignal<HomeWeatherLocation | undefined>({
        name: "Saved",
        latitude: 40,
        longitude: 2,
      });
    return {
      setIdentity,
      setLocation,
      view: createHomeLocation({
        identity,
        ready: () => true,
        enabled: () => true,
        location,
        choose,
        locate,
      }),
    };
  });
  try {
    await settle();
    expect(locate).not.toHaveBeenCalled();
    host.setLocation(undefined);
    await settle();
    expect(locate).toHaveBeenCalledOnce();
    const first = locate.mock.calls[0]?.[0];
    host.setIdentity({});
    await settle();
    expect(first?.aborted).toBe(true);
    finishes[0]!({ name: "Retired", latitude: 1, longitude: 1 });
    await settle();
    expect(choose).not.toHaveBeenCalled();
    expect(host.view.pending()).toBe(true);
    finishes[1]!({ name: "Current", latitude: 2, longitude: 2 });
    await settle();
    expect(choose).toHaveBeenCalledExactlyOnceWith({ name: "Current", latitude: 2, longitude: 2 });
    expect(host.view.pending()).toBe(false);
  } finally {
    dispose();
  }
});

it("aborts an explicit position retry when the account changes and never saves its delayed result", async () => {
  let dispose!: () => void, finish!: (v: HomeWeatherLocation) => void;
  const choose = vi.fn(() => true),
    locate = vi.fn(
      (_signal?: AbortSignal) =>
        new Promise<HomeWeatherLocation>((done) => {
          finish = done;
        }),
    );
  const city = { name: "Saved city", latitude: 40, longitude: 2 };
  const host = createRoot((end) => {
    dispose = end;
    const [identity, setIdentity] = createSignal<object>({});
    return {
      setIdentity,
      view: createHomeLocation({
        identity,
        ready: () => true,
        enabled: () => true,
        location: () => city,
        choose,
        locate,
      }),
    };
  });
  try {
    await settle();
    const pending = host.view.locate();
    expect(locate.mock.calls[0]?.[0]?.aborted).toBe(false);
    host.setIdentity({});
    await settle();
    expect(locate.mock.calls[0]?.[0]?.aborted).toBe(true);
    finish({ name: "Retired", latitude: 1, longitude: 1 });
    await pending;
    expect(choose).not.toHaveBeenCalled();
    expect(host.view.pending()).toBe(false);
  } finally {
    dispose();
  }
});

it("keeps an explicit saved-city request alive through unrelated profile reloads", async () => {
  let dispose!: () => void, finish!: (value: HomeWeatherLocation) => void;
  const choose = vi.fn(() => true),
    locate = vi.fn(
      (_signal?: AbortSignal) =>
        new Promise<HomeWeatherLocation>((resolve) => {
          finish = resolve;
        }),
    );
  const city = { name: "Saved", latitude: 40, longitude: 2 },
    identity = {};
  const host = createRoot((end) => {
    dispose = end;
    const [location, setLocation] = createSignal(city);
    return {
      setLocation,
      view: createHomeLocation({
        identity: () => identity,
        ready: () => true,
        enabled: () => true,
        location,
        choose,
        locate,
      }),
    };
  });
  try {
    await settle();
    const pending = host.view.locate();
    host.setLocation({ ...city });
    await settle();
    expect(locate.mock.calls[0]?.[0]?.aborted).toBe(false);
    expect(host.view.pending()).toBe(true);
    finish({ name: "Current", latitude: 41, longitude: 3 });
    await pending;
    expect(choose).toHaveBeenCalledExactlyOnceWith({ name: "Current", latitude: 41, longitude: 3 });
  } finally {
    dispose();
  }
});
it("surfaces a refused preference write instead of pretending the current position was saved", async () => {
  let dispose!: () => void;
  const view = createRoot((end) => {
    dispose = end;
    return createHomeLocation({
      identity: () => "owner",
      ready: () => true,
      enabled: () => true,
      location: () => ({ name: "Saved", latitude: 40, longitude: 2 }),
      choose: () => false,
      locate: async () => ({ name: "Current", latitude: 41, longitude: 3 }),
    });
  });
  try {
    await settle();
    await view.locate();
    expect(view.error()).toMatch(/enregistrée/);
  } finally {
    dispose();
  }
});

it("retires a position reply after the user explicitly chooses a different city", async () => {
  let dispose!: () => void, finish!: (value: HomeWeatherLocation) => void;
  const choose = vi.fn(() => true),
    locate = vi.fn(
      (_signal?: AbortSignal) =>
        new Promise<HomeWeatherLocation>((resolve) => {
          finish = resolve;
        }),
    );
  const host = createRoot((end) => {
    dispose = end;
    const [location, setLocation] = createSignal({ name: "Saved", latitude: 40, longitude: 2 });
    return {
      setLocation,
      view: createHomeLocation({
        identity: () => "owner",
        ready: () => true,
        enabled: () => true,
        location,
        choose,
        locate,
      }),
    };
  });
  try {
    await settle();
    const pending = host.view.locate();
    host.setLocation({ name: "Chosen", latitude: 42, longitude: 4 });
    await settle();
    expect(locate.mock.calls[0]?.[0]?.aborted).toBe(true);
    finish({ name: "Retired", latitude: 41, longitude: 3 });
    await pending;
    expect(choose).not.toHaveBeenCalled();
    expect(host.view.pending()).toBe(false);
  } finally {
    dispose();
  }
});

it("explains an explicit click before profile readiness without requesting a position", async () => {
  let dispose!: () => void;
  const locate = vi.fn();
  const view = createRoot((end) => {
    dispose = end;
    return createHomeLocation({
      identity: () => "owner",
      ready: () => false,
      enabled: () => true,
      location: () => undefined,
      choose: () => true,
      locate,
    });
  });
  try {
    await settle();
    await view.locate();
    expect(locate).not.toHaveBeenCalled();
    expect(view.error()).toMatch(/préférences météo/);
  } finally {
    dispose();
  }
});

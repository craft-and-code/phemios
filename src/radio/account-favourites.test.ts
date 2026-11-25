import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import {
  createAccountRadioFavourites,
  radioListenLaterKey,
  radioFavouriteOwner,
  type RadioFavouriteOwner,
} from "./account-favourites";
const session = {
  server: "https://radio-library.example",
  account: { id: "account-one", username: "listener", role: "user" },
  nativeSession: "first-login",
};
const station = {
  uuid: "12345678-1234-1234-1234-123456789012",
  name: "Station",
  country: "France",
  tags: "",
  codec: "MP3",
  bitrate: 128,
};

it("requires a current account only for favourites and discards an old owner's delayed response", async () => {
  let owner!: (value: RadioFavouriteOwner | undefined) => void,
    finish!: (value: unknown) => void,
    dispose!: () => void;
  let favourites!: ReturnType<typeof createAccountRadioFavourites>;
  const request = vi.fn(() => new Promise((resolve) => (finish = resolve)));
  createRoot((end) => {
    dispose = end;
    const [current, set] = createSignal<RadioFavouriteOwner>();
    owner = set;
    favourites = createAccountRadioFavourites(current, request);
  });
  await Promise.resolve();
  expect(request).not.toHaveBeenCalled();
  expect(favourites.stations()).toEqual([]);
  owner(radioFavouriteOwner("server", session));
  expect(request).toHaveBeenCalledOnce();
  owner(undefined);
  finish({ values: {} });
  await Promise.resolve();
  await Promise.resolve();
  expect(favourites.stations()).toEqual([]);
  expect(favourites.available()).toBe(false);
  dispose();
});
it("stores favourites in the authenticated preferences and never stores stream tokens", async () => {
  let dispose!: () => void, favourites!: ReturnType<typeof createAccountRadioFavourites>;
  const request = vi.fn(async (_owner, method, value) =>
    method === "GET" ? { values: {} } : value,
  );
  createRoot((end) => {
    dispose = end;
    favourites = createAccountRadioFavourites(
      () => radioFavouriteOwner("server", session),
      request,
    );
  });
  await Promise.resolve();
  await Promise.resolve();
  await favourites.toggle({
    uuid: "12345678-1234-1234-1234-123456789012",
    name: "Station",
    country: "France",
    tags: "",
    codec: "MP3",
    bitrate: 128,
  });
  expect(favourites.stations()).toHaveLength(1);
  expect(request.mock.calls[1]?.[1]).toBe("PATCH");
  expect(JSON.stringify(request.mock.calls[1])).not.toContain("token");
  dispose();
});
it("refuses a malformed stored value rather than replacing it with an empty favourite list", async () => {
  let dispose!: () => void, favourites!: ReturnType<typeof createAccountRadioFavourites>;
  const request = vi.fn(async () => ({ values: { "phemios.radio-favourites": false } }));
  createRoot((end) => {
    dispose = end;
    favourites = createAccountRadioFavourites(
      () => radioFavouriteOwner("server", session),
      request,
    );
  });
  await Promise.resolve();
  await Promise.resolve();
  expect(favourites.available()).toBe(false);
  expect(favourites.error()).not.toBe("");
  dispose();
});

it("retains favourites for a renamed account and clears them before reading a recreated same-name account", async () => {
  await createRoot(async (dispose) => {
    const original = {
      server: "https://radio-library.example",
      account: { id: "account-one", username: "listener", role: "user" },
    };
    const [session, setSession] = createSignal(original);
    const [source, setSource] = createSignal<"local" | "server">("server");
    const station = {
      uuid: "12345678-1234-1234-1234-123456789012",
      name: "Private favourite choice",
      country: "France",
      tags: "",
      codec: "MP3",
      bitrate: 128,
    };
    let finish!: (value: unknown) => void;
    const request = vi
      .fn()
      .mockResolvedValueOnce({
        values: { "phemios.radio-favourites": { version: 1, stations: [station] } },
      })
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValue({ values: {} });
    const favourites = createAccountRadioFavourites(
      () => radioFavouriteOwner(source(), session()),
      request,
    );
    try {
      for (let step = 0; step < 4; step++) await Promise.resolve();
      expect(favourites.stations()).toEqual([station]);
      setSession({ ...original, account: { ...original.account, username: "renamed" } });
      expect(request).toHaveBeenCalledOnce();
      expect(favourites.stations()).toEqual([station]);
      setSession({
        ...original,
        account: { ...original.account, id: "account-two", username: "renamed" },
      });
      expect(request).toHaveBeenCalledTimes(2);
      expect(favourites.stations()).toEqual([]);
      expect(favourites.available()).toBe(false);
      finish({ values: {} });
      for (let step = 0; step < 4; step++) await Promise.resolve();
      expect(favourites.available()).toBe(true);
      expect(favourites.stations()).toEqual([]);
      setSession({ ...session(), server: "https://another-library.example" });
      expect(request).toHaveBeenCalledTimes(3);
      setSource("local");
      expect(request).toHaveBeenCalledTimes(4);
    } finally {
      dispose();
    }
  });
});

it("retires a favourite update on a new login to the same account and captures the source and original ticket", async () => {
  await createRoot(async (dispose) => {
    const [current, setCurrent] = createSignal(radioFavouriteOwner("local", session));
    let confirmOld!: (reply: unknown) => void;
    const prefs = { values: {} };
    const request = vi
      .fn()
      .mockResolvedValueOnce(prefs)
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            confirmOld = resolve;
          }),
      )
      .mockResolvedValueOnce(prefs);
    const favourites = createAccountRadioFavourites(current, request);
    try {
      await vi.waitFor(() => expect(favourites.available()).toBe(true));
      const pending = favourites.toggle(station);
      expect(request.mock.calls[1]?.slice(0, 2)).toEqual([{ source: "local", session }, "PATCH"]);
      const next = { ...session, nativeSession: "next-login" };
      setCurrent(radioFavouriteOwner("local", next));
      await vi.waitFor(() => expect(request).toHaveBeenCalledTimes(3));
      expect(request.mock.calls[2]).toEqual([{ source: "local", session: next }, "GET"]);
      confirmOld(prefs);
      await pending;
      expect(favourites.stations()).toEqual([]);
      expect(favourites.busy()).toBe(false);
    } finally {
      dispose();
    }
  });
});

it("keeps radio listen-later separate from favourites and changes state only after a confirmed write", async () => {
  let dispose!: () => void, later!: ReturnType<typeof createAccountRadioFavourites>;
  let fail = false;
  const values = { "phemios.radio-favourites": { version: 1, stations: [station] } };
  const request = vi.fn(async (_owner, method, body) => {
    if (method === "GET") return { values };
    if (fail) throw Error("Offline");
    return body;
  });
  createRoot((end) => {
    dispose = end;
    later = createAccountRadioFavourites(
      () => radioFavouriteOwner("server", session),
      request,
      radioListenLaterKey,
    );
  });
  try {
    await Promise.resolve();
    await Promise.resolve();
    expect(later.stations()).toEqual([]);
    expect(await later.toggle(station)).toBe(true);
    expect(later.stations()).toEqual([station]);
    expect(request.mock.calls[1]?.[2]).toEqual({
      values: { [radioListenLaterKey]: { version: 1, stations: [station] } },
    });
    fail = true;
    expect(await later.remove(station.uuid)).toBe(false);
    expect(later.has(station.uuid)).toBe(true);
    expect(later.error()).toContain("Offline");
    fail = false;
    expect(await later.clear()).toBe(true);
    expect(later.stations()).toEqual([]);
    expect(values["phemios.radio-favourites"].stations).toEqual([station]);
  } finally {
    dispose();
  }
});

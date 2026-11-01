import { expect, it, vi } from "vitest";
import { albumDspHost, type AlbumDspContext } from "./album-dsp";
const context = (): AlbumDspContext => ({
  reference: "release:album",
  owner: {
    server: "https://example.invalid",
    account: { id: "alice", username: "alice", role: "user" },
  },
  document: null,
  revision: null,
});
it("forwards album conversion and revision-bound writes without changing the listening profile", async () => {
  const held = context();
  const native = vi
    .fn()
    .mockResolvedValue(
      JSON.stringify({ version: 1, profile: { preamp: -3 }, album_document: "canonical" }),
    );
  const write = vi.fn();
  const host = albumDspHost({
    context: () => held,
    current: (value) => value === held,
    native,
    write,
  });
  expect(await host.read()).toBe('{"preamp":-3}');
  expect(JSON.parse(native.mock.calls[0]![1] as string)).toEqual({
    action: "album_load",
    sample_rate: 48000,
    document: null,
  });
  await host.save("opaque preset");
  expect(write).toHaveBeenLastCalledWith(held, {
    album_dsp: "canonical",
    expected_album_dsp: null,
  });
  held.revision = "known revision";
  await host.clear();
  expect(write).toHaveBeenLastCalledWith(held, {
    album_dsp: null,
    expected_album_dsp: "known revision",
  });
});
it("retires native preset replies before another album or login can be written", async () => {
  const old = context();
  let current = old,
    finish!: (value: string) => void;
  const native = vi.fn().mockImplementation(
    () =>
      new Promise<string>((resolve) => {
        finish = resolve;
      }),
  );
  const write = vi.fn();
  const host = albumDspHost({
    context: () => current,
    current: (held) => held === current,
    native,
    write,
  });
  const pending = host.save("old preset");
  current = context();
  finish(JSON.stringify({ version: 1, profile: {}, album_document: "old correction" }));
  await expect(pending).rejects.toThrow();
  expect(write).not.toHaveBeenCalled();
});
it("preserves the draft after a native conversion error without attempting a server write", async () => {
  const held = context(),
    write = vi.fn();
  const host = albumDspHost({
    context: () => held,
    current: () => true,
    native: async () => {
      throw Error("invalid profile");
    },
    write,
  });
  await expect(host.save("bad")).rejects.toThrow("invalid profile");
  expect(write).not.toHaveBeenCalled();
});

import { expect, it, vi } from "vitest";
import { copyToWebFolder, exportComponents, type WebFolder } from "./folder-copy";
function fixture() {
  const write = vi.fn().mockResolvedValue(undefined),
    close = vi.fn().mockResolvedValue(undefined),
    abort = vi.fn().mockResolvedValue(undefined);
  const folders: string[] = [],
    files: string[] = [];
  const folder: WebFolder = {
    name: "USB",
    getDirectoryHandle: async (name) => {
      folders.push(name);
      return folder;
    },
    getFileHandle: async (name) => {
      files.push(name);
      return { createWritable: async () => ({ write, close, abort }) };
    },
  };
  return { folder, folders, files, write, close, abort };
}
it("writes original bytes serially into a fresh export directory, preserving planned filenames", async () => {
  const disk = fixture(),
    signal = new AbortController().signal,
    progress = vi.fn();
  const read = vi.fn(async (ref: string) => ({
    bytes: new Uint8Array([1, 2, 3]).buffer,
    components: ["Artist", "Album", `${ref}.flac`],
  }));
  await copyToWebFolder({
    folder: disk.folder,
    references: ["one", "two"],
    signal,
    read,
    progress,
  });
  expect(disk.folders[0]).toMatch(/^Phemios-[0-9a-f-]{36}$/);
  expect(disk.files).toEqual(["one.flac", "two.flac"]);
  expect(disk.write.mock.calls[0]?.[0]).toEqual(new Uint8Array([1, 2, 3]).buffer);
  expect(disk.close).toHaveBeenCalledTimes(2);
  expect(progress.mock.calls.map((row) => row[0])).toEqual([1, 2]);
});
it("cancellation during a pending read never creates or writes its output file", async () => {
  const disk = fixture(),
    controller = new AbortController();
  const read = vi.fn(async () => {
    controller.abort();
    return { bytes: new ArrayBuffer(1), components: ["one.flac"] };
  });
  await expect(
    copyToWebFolder({
      folder: disk.folder,
      references: ["one"],
      signal: controller.signal,
      read,
      progress: vi.fn(),
    }),
  ).rejects.toThrow();
  expect(disk.files).toEqual([]);
  expect(disk.write).not.toHaveBeenCalled();
});
it("cancellation during a write aborts it before commit and stops remaining files", async () => {
  const disk = fixture(),
    controller = new AbortController();
  disk.write.mockImplementation(async () => {
    controller.abort();
  });
  const read = vi.fn(async () => ({ bytes: new ArrayBuffer(1), components: ["one.flac"] }));
  await expect(
    copyToWebFolder({
      folder: disk.folder,
      references: ["one", "two"],
      signal: controller.signal,
      read,
      progress: vi.fn(),
    }),
  ).rejects.toThrow();
  expect(disk.abort).toHaveBeenCalledOnce();
  expect(disk.close).not.toHaveBeenCalled();
  expect(read).toHaveBeenCalledOnce();
});
it("refuses path traversal, platform separators and colliding names instead of overwriting", async () => {
  for (const components of [
    ["..", "one"],
    ["/etc"],
    ["a\\b"],
    ["a:b"],
    ["name."],
    ["name "],
    [],
    undefined,
  ])
    expect(() => exportComponents(components)).toThrow();
  const disk = fixture(),
    read = vi.fn(async () => ({ bytes: new ArrayBuffer(1), components: ["one.flac"] }));
  await expect(
    copyToWebFolder({
      folder: disk.folder,
      references: ["one", "two"],
      signal: new AbortController().signal,
      read,
      progress: vi.fn(),
    }),
  ).rejects.toThrow("même nom");
  expect(disk.close).toHaveBeenCalledOnce();
});

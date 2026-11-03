import { it, expect, vi } from "vitest";
import { readFolderContent } from "./folder-content";
const id = "folder-file",
  revision = "a".repeat(32);
const part = (patch = {}) => ({
  id,
  name: "analysis.json",
  size: 4,
  offset: 0,
  revision,
  bytes: [123, 125],
  nextOffset: 2,
  ...patch,
});
it("joins exact original chunks and binds every subsequent offset to its revision", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce(part())
    .mockResolvedValueOnce(part({ offset: 2, bytes: [10, 13], nextOffset: null }));
  const file = await readFolderContent(read, id, new AbortController().signal, () => true, 100);
  expect([...file.bytes]).toEqual([123, 125, 10, 13]);
  expect(read.mock.calls[1]?.[1]).toMatchObject({ offset: "2", revision });
});
it("refuses changed, non-progressing, oversized and malformed content", async () => {
  for (const bad of [
    part({ bytes: [999] }),
    part({ nextOffset: 0 }),
    part({ size: 101 }),
    part({ offset: 1 }),
    part({ nextOffset: null }),
  ]) {
    await expect(
      readFolderContent(
        vi.fn().mockResolvedValue(bad),
        id,
        new AbortController().signal,
        () => true,
        100,
      ),
    ).rejects.toThrow();
  }
  const read = vi
    .fn()
    .mockResolvedValueOnce(part())
    .mockResolvedValueOnce(part({ offset: 2, revision: "b".repeat(32), nextOffset: null }));
  await expect(
    readFolderContent(read, id, new AbortController().signal, () => true, 100),
  ).rejects.toThrow("changé");
});
it("retires a response on abort or account change before exposing its bytes", async () => {
  const controller = new AbortController();
  const read = vi.fn().mockImplementation(async () => {
    controller.abort();
    return part();
  });
  await expect(readFolderContent(read, id, controller.signal, () => true, 100)).rejects.toThrow(
    "annulée",
  );
  expect(read).toHaveBeenCalledTimes(1);
});
it("accepts an empty original file without an invented data byte", async () => {
  const file = await readFolderContent(
    vi.fn().mockResolvedValue(part({ size: 0, bytes: [], nextOffset: null })),
    id,
    new AbortController().signal,
    () => true,
    100,
  );
  expect(file.bytes.length).toBe(0);
});

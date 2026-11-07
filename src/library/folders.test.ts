import { expect, it, vi } from "vitest";
import { readFolderRoots, libraryFolderProvider, parseArtistFolderImages } from "./folders";
const root = { id: "folder-" + "a".repeat(32), rootId: "folder-" + "a".repeat(32), name: "Music" };

it("opens nested artist images with the exact child selector returned by Aède", async () => {
  const parentId = root.id + ".416c62756d";
  const id = parentId + "2f636f7665722e6a7067";
  const entry = { rootId: root.id, parentId, id, name: "cover.jpg", kind: "image", size: 1 };
  const reference = "artist:@phemios/local/horizons";
  const payload = { reference, entries: [entry], partial: false };
  const inventory = parseArtistFolderImages(payload, reference);
  const read = vi.fn().mockResolvedValue({
    id,
    name: entry.name,
    revision: "a".repeat(32),
    offset: 0,
    size: 1,
    bytes: [0],
    nextOffset: null,
  });
  const preview = await libraryFolderProvider(read, () => true).preview!(
    inventory.entries[0]!,
    new AbortController().signal,
  );
  expect(read).toHaveBeenCalledWith("/api/me/v1/folders/content", { id, offset: "0" });
  expect(preview.kind).toBe("image");
  preview.dispose?.();
  for (const entries of [
    [{ ...entry, id: root.id }],
    [entry, entry],
    [{ ...entry, name: "x.svg" }],
  ])
    expect(() => parseArtistFolderImages({ ...payload, entries }, reference)).toThrow("invalide");
});
it("refuses older engines rather than pretending that no library folders exist", async () => {
  const read = vi.fn().mockResolvedValue({ capabilities: [] });
  await expect(readFolderRoots(read, () => true)).rejects.toThrow("Aède");
  expect(read).toHaveBeenCalledTimes(1);
});
it("retiring an owner stops roots before the next dispatch", async () => {
  let current = true;
  const read = vi.fn().mockImplementation(async () => {
    current = false;
    return { capabilities: ["library_folders_v1"] };
  });
  expect(await readFolderRoots(read, () => current)).toEqual([]);
  expect(read).toHaveBeenCalledTimes(1);
});
it("rejects duplicate or contradictory root identities", async () => {
  const read = vi
    .fn()
    .mockResolvedValueOnce({ capabilities: ["library_folders_v1"] })
    .mockResolvedValueOnce({ roots: [root, root] });
  await expect(readFolderRoots(read, () => true)).rejects.toThrow("invalide");
});
it("keeps a completed bootstrap independent of later folder navigation and rejects retired replies", async () => {
  let current = true;
  const read = vi.fn().mockResolvedValue({
    location: { ...root, trail: [root] },
    entries: [],
    revision: "1",
    nextCursor: null,
  });
  const provider = libraryFolderProvider(read, () => current);
  expect((await provider.list(root.id, root.id, null, new AbortController().signal)).revision).toBe(
    "1",
  );
  current = false;
  await expect(provider.list(root.id, root.id, null, new AbortController().signal)).rejects.toThrow(
    "contexte",
  );
  expect(read).toHaveBeenCalledTimes(1);
});
it("does not publish a response after cancellation or with a different root", async () => {
  const controller = new AbortController();
  const read = vi.fn().mockImplementation(async () => {
    controller.abort();
    return {};
  });
  await expect(
    libraryFolderProvider(read, () => true).list(root.id, root.id, null, controller.signal),
  ).rejects.toThrow("annulée");
  const wrong = async () => ({
    location: { ...root, rootId: "wrong", trail: [root] },
    entries: [],
    revision: "1",
    nextCursor: null,
  });
  await expect(
    libraryFolderProvider(wrong, () => true).list(
      root.id,
      root.id,
      null,
      new AbortController().signal,
    ),
  ).rejects.toThrow("incohérente");
});

it("previews JSON as inert text and refuses unsupported active image formats", async () => {
  const text = '{"message":"<script>inert</script>","peak":-1}';
  const bytes = [...new TextEncoder().encode(text)];
  const entry = {
    id: "file",
    rootId: root.id,
    parentId: root.id,
    name: "analysis.json",
    kind: "file" as const,
  };
  const read = vi.fn().mockResolvedValue({
    id: entry.id,
    name: entry.name,
    size: bytes.length,
    offset: 0,
    revision: "a".repeat(32),
    bytes,
    nextOffset: null,
  });
  const provider = libraryFolderProvider(read, () => true);
  const result = await provider.preview!(entry, new AbortController().signal);
  expect(result.kind).toBe("text");
  expect(result.text).toContain('"peak": -1');
  expect(result.text).toContain("<script>inert</script>");
  read.mockClear();
  await expect(
    provider.preview!(
      { ...entry, name: "active.svg", kind: "image" },
      new AbortController().signal,
    ),
  ).rejects.toThrow("indisponible");
  expect(read).not.toHaveBeenCalled();
});
it("gives image previews disposable URLs and rejects binary text", async () => {
  const entry = {
    id: "image",
    rootId: root.id,
    parentId: root.id,
    name: "cover.png",
    kind: "image" as const,
  };
  const read = vi.fn().mockResolvedValue({
    id: entry.id,
    name: entry.name,
    size: 1,
    offset: 0,
    revision: "a".repeat(32),
    bytes: [0],
    nextOffset: null,
  });
  const create = vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:fictional");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  try {
    const result = await libraryFolderProvider(read, () => true).preview!(
      entry,
      new AbortController().signal,
    );
    expect(result.url).toBe("blob:fictional");
    result.dispose?.();
    expect(revoke).toHaveBeenCalledWith("blob:fictional");
    await expect(
      libraryFolderProvider(read, () => true).preview!(
        { ...entry, name: "binary.log", kind: "file" },
        new AbortController().signal,
      ),
    ).rejects.toThrow("UTF-8");
  } finally {
    create.mockRestore();
    revoke.mockRestore();
  }
});

it("previews M3U/M3U8 as inert text without opening their references", async () => {
  const text =
    "#EXTM3U\n#EXTINF:42,Été\nhttps://example.invalid/audio.flac\n<script>inert</script>";
  for (const name of ["album.m3u", "ALBUM.M3U8"]) {
    const bytes = [...new TextEncoder().encode(text)];
    const entry = {
      id: "playlist",
      rootId: root.id,
      parentId: root.id,
      name,
      kind: "file" as const,
    };
    const read = vi.fn().mockResolvedValue({
      id: entry.id,
      name,
      size: bytes.length,
      offset: 0,
      revision: "a".repeat(32),
      bytes,
      nextOffset: null,
    });
    const result = await libraryFolderProvider(read, () => true).preview!(
      entry,
      new AbortController().signal,
    );
    expect(result).toEqual({ kind: "text", text });
    expect(read).toHaveBeenCalledExactlyOnceWith("/api/me/v1/folders/content", {
      id: entry.id,
      offset: "0",
    });
  }
});

it("admits Markdown text through the same bounded content reader", async () => {
  const text = "# Notes\n\n**Gras** <script>inert</script>";
  for (const name of ["notes.md", "NOTES.MARKDOWN"]) {
    const bytes = [...new TextEncoder().encode(text)];
    const entry = {
      id: "markdown",
      rootId: root.id,
      parentId: root.id,
      name,
      kind: "file" as const,
    };
    const read = vi.fn().mockResolvedValue({
      id: entry.id,
      name,
      size: bytes.length,
      offset: 0,
      revision: "a".repeat(32),
      bytes,
      nextOffset: null,
    });
    expect(
      await libraryFolderProvider(read, () => true).preview!(entry, new AbortController().signal),
    ).toEqual({ kind: "text", text });
    expect(read).toHaveBeenCalledExactlyOnceWith("/api/me/v1/folders/content", {
      id: entry.id,
      offset: "0",
    });
  }
});

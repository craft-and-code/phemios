import {
  createComponent,
  createMemo,
  createRoot,
  createSignal,
  Suspense,
  type JSX,
} from "solid-js";
import { expect, it, vi } from "vitest";
import { createM3UBrowser, createM3UFilter, type M3UScope } from "./m3u-browser";
const id = `m3u-file-${"a".repeat(64)}`;
const owner = {
  server: "https://music.example",
  account: { id: "listener-one", username: "listener", role: "user" },
};
const initial: M3UScope = {
  session: owner,
  source: "server",
  kind: "files",
  query: "artist",
  offset: 0,
};
const page = {
  items: [
    {
      id,
      name: "Artist collection",
      filename: "mix.m3u",
      path: "/music/mix.m3u",
      track_count: null,
    },
  ],
  total: 1,
  offset: 0,
  unavailable_roots: 0,
  unreadable_directories: 0,
};
const file = {
  ...page.items[0],
  id,
  filename: "mix.m3u",
  content: "one.flac\r\ntwo.mp3\r\n",
  track_count: 2,
};
const status = { capabilities: ["library_m3u_files"] };
const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
function mount(request: Parameters<typeof createM3UBrowser>[1]) {
  const [scope, setScope] = createSignal<M3UScope | undefined>(initial);
  let dispose!: () => void;
  const read = createRoot((cleanup) => {
    dispose = cleanup;
    return createM3UBrowser(createMemo(scope), request);
  });
  return { read, setScope, dispose };
}
it("lists metadata and searches every folder before reading only the explicit selected file", async () => {
  const request = vi.fn(async (path: string) =>
    path.endsWith("status") ? status : path.endsWith(id) ? file : page,
  );
  const { read, dispose } = mount(request);
  await settle();
  expect(read.page()?.items).toHaveLength(1);
  expect(read.artworkSupported()).toBe(false);
  expect(request).toHaveBeenNthCalledWith(
    2,
    "/api/me/v1/m3u-files",
    { offset: "0", limit: "50", q: "artist" },
    "server",
    owner,
  );
  expect(request).toHaveBeenCalledTimes(2);
  read.select(id);
  await settle();
  expect(read.detail()?.titles).toEqual(["one.flac", "two.mp3"]);
  expect(read.detail()?.source).toBe("server");
  await expect(read.fileForDownload(initial, read.page()!.items[0]!, false)).resolves.toMatchObject(
    {
      content: file.content,
    },
  );
  expect(request).toHaveBeenCalledTimes(3);
  dispose();
});
it("contains failed detail reads and supports a local retry without dropping the file list", async () => {
  let failed = true;
  const { read, dispose } = mount(async (path) => {
    if (path.endsWith("status")) return status;
    if (path.endsWith(id)) {
      if (failed) throw Error("File temporarily offline");
      return file;
    }
    return page;
  });
  await settle();
  read.select(id);
  await settle();
  expect(() => read.detail()).not.toThrow();
  expect(read.detailError()).toContain("offline");
  expect(read.page()?.total).toBe(1);
  failed = false;
  await read.retryDetail();
  await settle();
  expect(read.detailError()).toBe("");
  expect(read.detail()?.id).toBe(id);
  dispose();
});
it("hides selected data immediately and discards late detail after source or account replacement", async () => {
  let finish!: (value: unknown) => void;
  const { read, setScope, dispose } = mount(async (path) =>
    path.endsWith("status")
      ? status
      : path.endsWith(id)
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : page,
  );
  await settle();
  read.select(id);
  await settle();
  setScope({
    ...initial,
    source: "local",
    session: { ...owner, account: { ...owner.account, id: "listener-two" } },
  });
  expect(read.detail()).toBeUndefined();
  expect(read.selected()).toBe("");
  finish(file);
  await settle();
  expect(read.detail()).toBeUndefined();
  expect(read.detailError()).toBe("");
  setScope(undefined);
  expect(read.page()).toBeUndefined();
  expect(read.error()).toBe("");
  dispose();
});
it("keeps malformed pages recoverable and blocks unsupported folder APIs before enumeration", async () => {
  let malformed = true;
  const { read, dispose } = mount(async (path) =>
    path.endsWith("status") ? status : malformed ? { ...page, offset: 50 } : page,
  );
  await settle();
  expect(() => read.page()).not.toThrow();
  expect(read.error()).not.toBe("");
  malformed = false;
  await read.refetch();
  await settle();
  expect(read.error()).toBe("");
  expect(read.page()?.total).toBe(1);
  dispose();
  const request = vi.fn(async () => ({ capabilities: [] }));
  const unsupported = mount(request);
  await settle();
  expect(unsupported.read.error()).toContain("Aède");
  expect(request).toHaveBeenCalledTimes(1);
  unsupported.dispose();
});
it("stops admission and further enumeration after disposal during the capability read", async () => {
  let finish!: (value: unknown) => void;
  const request = vi.fn(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  const { read, dispose } = mount(request);
  dispose();
  finish(status);
  await settle();
  expect(request).toHaveBeenCalledTimes(1);
  expect(read.page()).toBeUndefined();
  expect(read.loading()).toBe(false);
});

it("refreshes capabilities after updating the same server without requiring reconnection", async () => {
  let modern = false;
  const { read, dispose } = mount(async (path) =>
    path.endsWith("status") ? { capabilities: modern ? ["library_m3u_files"] : [] } : page,
  );
  await settle();
  expect(read.error()).not.toBe("");
  modern = true;
  await read.refetch();
  await settle();
  expect(read.error()).toBe("");
  expect(read.page()?.total).toBe(1);
  dispose();
});

it("admits a download acknowledgement only for the same owner, category, query, page and selected file", async () => {
  const { read, setScope, dispose } = mount(async (path) =>
    path.endsWith("status") ? status : path.endsWith(id) ? file : page,
  );
  await settle();
  read.select(id);
  await settle();
  expect(read.captureFile(initial, id)()).toBe(true);
  expect(read.captureFile(initial, `m3u-file-${"b".repeat(64)}`)()).toBe(false);
  for (const change of [
    { query: "another" },
    { offset: 50 },
    { kind: "exports" as const },
    { source: "local" as const },
  ]) {
    setScope({ ...initial, ...change });
    expect(read.captureFile(initial, id)()).toBe(false);
    await settle();
    setScope(initial);
    await settle();
    read.select(id);
    await settle();
  }
  dispose();
  expect(read.captureFile(initial, id)()).toBe(false);
});

it("keeps the workspace mounted while only the selected M3U content loads", async () => {
  let reply!: (value: unknown) => void;
  let dispose!: () => void;
  let read!: ReturnType<typeof createM3UBrowser>;
  const view = createRoot((cleanup) => {
    dispose = cleanup;
    return createComponent(Suspense, {
      fallback: "whole-page-loader",
      get children() {
        read = createM3UBrowser(
          () => initial,
          async (path) =>
            path.endsWith("status")
              ? status
              : path.endsWith(id)
                ? new Promise((resolve) => {
                    reply = resolve;
                  })
                : page,
        );
        return createMemo(
          () => `${read.page()?.total ?? 0}:${read.detail()?.id ?? "content-loader"}`,
        ) as unknown as JSX.Element;
      },
    });
  });
  const rendered = () => {
    let value: unknown = view;
    while (typeof value === "function") value = value();
    return value;
  };
  await settle();
  read.select(id);
  await settle();
  expect(rendered()).toBe("1:content-loader");
  reply(file);
  await settle();
  expect(rendered()).toBe(`1:${id}`);
  dispose();
});

it("cancels a refresh without publishing its late response or losing retained selection", async () => {
  let finish!: (value: unknown) => void,
    delayed = false;
  const { read, dispose } = mount(async (path) =>
    path.endsWith("status")
      ? status
      : path.endsWith(id)
        ? file
        : delayed
          ? new Promise((resolve) => {
              finish = resolve;
            })
          : page,
  );
  await settle();
  read.select(id);
  await settle();
  delayed = true;
  const pending = read.refetch();
  await settle();
  expect(read.refreshing()).toBe(true);
  read.cancel();
  expect(read.refreshing()).toBe(false);
  expect(read.page()?.total).toBe(1);
  expect(read.selected()).toBe(id);
  finish({ ...page, total: 0, items: [] });
  await pending;
  await settle();
  expect(read.page()?.total).toBe(1);
  expect(read.selected()).toBe(id);
  dispose();
});

it("does not revive an old download after returning to an equivalent file scope", async () => {
  const { read, setScope, dispose } = mount(async (path) =>
    path.endsWith("status") ? status : path.endsWith(id) ? file : page,
  );
  await settle();
  read.select(id);
  await settle();
  const current = read.captureFile(initial, id);
  expect(current()).toBe(true);
  setScope(undefined);
  await settle();
  const replacement = { ...initial };
  setScope(replacement);
  await settle();
  read.select(id);
  await settle();
  expect(current()).toBe(false);
  expect(read.captureFile(initial, id)()).toBe(false);
  expect(read.captureFile(replacement, id)()).toBe(true);
  dispose();
});

it("retires download acknowledgement when the same file is selected again", async () => {
  const { read, dispose } = mount(async (path) =>
    path.endsWith("status") ? status : path.endsWith(id) ? file : page,
  );
  await settle();
  read.select(id);
  await settle();
  const current = read.captureFile(initial, id);
  expect(current()).toBe(true);
  read.select(id);
  await settle();
  expect(current()).toBe(false);
  expect(read.captureFile(initial, id)()).toBe(true);
  dispose();
});

it("requests optional artwork only when advertised, in the existing bounded page request", async () => {
  const request = vi.fn(async (path: string) =>
    path.endsWith("status") ? { capabilities: ["library_m3u_files", "m3u_artwork_v1"] } : page,
  );
  const { read, dispose } = mount(request);
  await settle();
  expect(read.page()?.items).toHaveLength(1);
  expect(request).toHaveBeenNthCalledWith(
    2,
    "/api/me/v1/m3u-files",
    {
      offset: "0",
      limit: "50",
      q: "artist",
      artwork: "true",
    },
    "server",
    owner,
  );
  expect(read.artworkSupported()).toBe(true);
  expect(request).toHaveBeenCalledTimes(2);
  dispose();
});

it("retires a delayed row action on entering and leaving the preview", async () => {
  const { read, dispose } = mount(async (path) =>
    path.endsWith("status") ? status : path.endsWith(id) ? file : page,
  );
  await settle();
  const row = read.page()!.items[0]!;
  const fromGallery = read.captureRow(initial, row);
  expect(fromGallery()).toBe(true);
  read.select(id);
  expect(fromGallery()).toBe(false);
  const fromPreview = read.captureRow(initial, row);
  expect(fromPreview()).toBe(true);
  read.clearSelection();
  expect(fromPreview()).toBe(false);
  expect(fromGallery()).toBe(false);
  const roundTrip = read.captureRow(initial, row);
  read.select(id);
  read.clearSelection();
  expect(roundTrip()).toBe(false);
  dispose();
});

it("hands native downloads a row identity without reading a second copy of its body", async () => {
  const request = vi.fn(async (path: string) =>
    path.endsWith("status") ? status : path.endsWith(id) ? file : page,
  );
  const { read, setScope, dispose } = mount(request);
  await settle();
  const row = read.page()!.items[0]!;
  await expect(read.fileForDownload(initial, row, true)).resolves.toEqual({ id, source: "server" });
  expect(request).toHaveBeenCalledTimes(2);
  setScope({ ...initial, source: "local" });
  await expect(read.fileForDownload(initial, row, true)).resolves.toBeUndefined();
  dispose();
});

it("downloads a gallery row without opening a preview and retires a late file after leaving its page", async () => {
  let finish!: (value: unknown) => void;
  const request = vi.fn(async (path: string) =>
    path.endsWith("status")
      ? status
      : path.endsWith(id)
        ? new Promise((resolve) => {
            finish = resolve;
          })
        : page,
  );
  const { read, setScope, dispose } = mount(request);
  await settle();
  const row = read.page()!.items[0]!;
  const pending = read.fileForDownload(initial, row, false);
  expect(read.selected()).toBe("");
  expect(request).toHaveBeenLastCalledWith(`/api/me/v1/m3u-files/${id}`, {}, "server", owner);
  setScope({ ...initial, query: "other" });
  finish(file);
  expect(await pending).toBeUndefined();
  dispose();
});
it("returns to the gallery without enumerating or playing another list", async () => {
  const request = vi.fn(async (path: string) =>
    path.endsWith("status") ? status : path.endsWith(id) ? file : page,
  );
  const { read, dispose } = mount(request);
  await settle();
  read.select(id);
  await settle();
  expect(read.selectedRow()?.id).toBe(id);
  const calls = request.mock.calls.length;
  read.clearSelection();
  await settle();
  expect(read.selected()).toBe("");
  expect(read.detail()).toBeUndefined();
  expect(read.page()?.total).toBe(1);
  expect(request).toHaveBeenCalledTimes(calls);
  const downloaded = await read.fileForDownload(initial, read.page()!.items[0]!, false);
  expect(downloaded).toMatchObject({ content: file.content });
  expect(read.selected()).toBe("");
  dispose();
});

it("enumerates only submitted gallery queries and retires private drafts on owner replacement", async () => {
  let dispose!: () => void;
  const request = vi.fn<Parameters<typeof createM3UBrowser>[1]>(async (path) =>
    path.endsWith("status") ? status : { ...page, offset: 0 },
  );
  const [session, setSession] = createSignal(owner);
  const { filter, read } = createRoot((cleanup) => {
    dispose = cleanup;
    const filter = createM3UFilter(session);
    const read = createM3UBrowser(
      createMemo(() => ({
        ...initial,
        session: session(),
        query: filter.query(),
        offset: filter.offset(),
      })),
      request,
    );
    return { filter, read };
  });
  await settle();
  expect(request).toHaveBeenCalledTimes(2);
  filter.setDraft("private artist");
  await settle();
  expect(filter.draft()).toBe("private artist");
  expect(filter.query()).toBe("");
  expect(request).toHaveBeenCalledTimes(2);
  filter.setQuery(filter.draft());
  await settle();
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[2]?.[1]).toMatchObject({ q: "private artist" });
  const replacement = { ...owner, account: { ...owner.account, id: "other" } };
  setSession(replacement);
  expect(filter.query()).toBe("");
  expect(filter.draft()).toBe("");
  expect(filter.offset()).toBe(0);
  await settle();
  expect(request.mock.calls.at(-1)?.[1]).not.toHaveProperty("q");
  expect(request.mock.calls.at(-1)?.[3]).toBe(replacement);
  expect(read.page()?.total).toBe(1);
  setSession(owner);
  expect(filter.query()).toBe("");
  expect(filter.draft()).toBe("");
  await settle();
  expect(request.mock.calls.at(-1)?.[1]).not.toHaveProperty("q");
  dispose();
});

it("moves back to the last available page when a refreshed M3U inventory shrinks", async () => {
  const { read, setScope, dispose } = mount(async (path, query) =>
    path.endsWith("status")
      ? status
      : {
          ...page,
          total: 1,
          offset: Number(query.offset),
          items: Number(query.offset) ? [] : page.items,
        },
  );
  try {
    await settle();
    setScope({ ...initial, offset: 50 });
    await settle();
    expect(read.recoveryOffset()).toBe(0);
  } finally {
    dispose();
  }
});

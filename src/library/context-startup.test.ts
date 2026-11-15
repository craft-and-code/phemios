import { expect, it, vi } from "vitest";
import { mountLibrary } from "./context-test-fixtures";
import * as desktop from "../platform/desktop";

vi.mock("../platform/desktop", async () => {
  const { mockLibraryDesktop } = await import("./context-desktop-test-fixtures");
  return mockLibraryDesktop();
});

it("keeps session restoration pending until the first local annotations arrive", async () => {
  const account = {
    nativeSession: "restored-local-session",
    server: "https://fixture.example",
    account: { id: "fixture-admin", username: "fixture-admin", role: "admin" },
  };
  vi.spyOn(desktop, "isNative").mockReturnValue(true);
  vi.spyOn(desktop, "cachedAede").mockResolvedValue(null);
  vi.mocked(desktop.restoreAedeSession).mockImplementation(async (source) =>
    source === "local" ? account : undefined,
  );
  let finish!: (value: unknown) => void;
  vi.mocked(desktop.requestAede).mockImplementation(
    async (path, _query, _method, _body, _source, captured) => {
      if (path === "/api/auth/v1/session") return { ...captured?.account, enabled: true };
      if (path === "/api/me/v1/annotations")
        return new Promise((resolve) => {
          finish = resolve;
        });
      return {};
    },
  );
  const library = mountLibrary();
  expect(library.restoringSessions()).toBe(true);
  await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
  expect(library.localSession()).toBe(account);
  expect(library.restoringSessions()).toBe(true);
  const reference = "release:@phemios/local/example-edition";
  finish({
    items: [{ reference, tags: ["Live"], loved: false, note: null, rating: null }],
    total: 1,
    scanned_at: 1,
    offset: 0,
    limit: 200,
  });
  await vi.waitFor(() => expect(library.restoringSessions()).toBe(false));
  expect(library.annotations[reference]?.tags).toEqual(["Live"]);
});

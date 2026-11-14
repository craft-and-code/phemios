import { createRoot } from "solid-js";
import { expect, it, vi } from "vitest";
import type { ReattachmentView } from "../components/ReattachmentView";
import { PersonalReattachments } from "./PersonalReattachments";

const held = vi.hoisted(() => ({
  view: undefined as Parameters<typeof ReattachmentView>[0] | undefined,
  request: vi.fn(),
  sync: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
}));
vi.mock("../library/context", () => {
  const owner = { account: { role: "user" } };
  return {
    useLibrary: () => ({
      session: () => owner,
      source: () => "local",
      parental: { available: () => true, viewScope: () => "default" },
      sync: held.sync,
    }),
  };
});
vi.mock("../platform/desktop", () => ({ requestAede: held.request }));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/RefreshButton", () => ({ RefreshButton: () => undefined }));
vi.mock("../components/ReattachmentView", () => ({
  ReattachmentView: (props: Parameters<typeof ReattachmentView>[0]) => {
    held.view = props;
  },
}));

it.each([false, true])(
  "serializes recovery reads and returns to page one after a bulk operation (already empty: %s)",
  async (alreadyEmpty) => {
    held.sync.mockClear();
    const summary = {
      annotations: 1,
      plays: 0,
      counts: 0,
      relations: 0,
      playlists: 0,
      scrobbles: 0,
    };
    const revision = "0123456789abcdef";
    let total = 51;
    let releaseHistory: (() => void) | undefined;
    let active = 0;
    const requests: string[] = [];
    held.request.mockImplementation(
      async (
        path: string,
        query: { view?: string; offset?: string },
        method: string,
        body: unknown,
      ) => {
        if (path === "/api/v1/status")
          return {
            capabilities: ["personal_reattachments_v1", "personal_reattachment_forget_all_v1"],
          };
        const { action } = (body ?? {}) as { action?: string };
        requests.push(action ?? `${query.view}:${query.offset}`);
        active++;
        try {
          if (active !== 1) throw Error("Competing store lock");
          if (requests.length === 2 && query.view === "history")
            await new Promise<void>((resolve) => (releaseHistory = resolve));
          await Promise.resolve();
          if (method === "POST") {
            const response = { total, applied: action === "forget_all", revision, summary };
            if (response.applied) total = 0;
            return response;
          }
          const offset = Number(query.offset);
          const count = query.view === "waiting" ? total : 0;
          return {
            view: query.view,
            offset,
            limit: 50,
            total: count,
            items: Array.from({ length: Math.min(50, Math.max(0, count - offset)) }, (_, i) => ({
              reference: `track:@phemios/local/${offset + i}`,
              title: "Missing",
              summary,
            })),
          };
        } finally {
          active--;
        }
      },
    );
    const dispose = createRoot((dispose) => {
      PersonalReattachments();
      return dispose;
    });
    try {
      await vi.waitFor(() => expect(releaseHistory).toBeTypeOf("function"));
      expect(held.view?.waiting?.total).toBe(51);
      held.view?.onForgetAll?.();
      await Promise.resolve();
      expect(requests).toEqual(["waiting:0", "history:0"]);
      releaseHistory?.();
      await vi.waitFor(() => expect(held.view?.forgetAllPreview?.total).toBe(51));
      held.view?.onCancel();
      held.view?.onPage("waiting", 50);
      await vi.waitFor(() => expect(held.view?.waiting?.offset).toBe(50));
      if (alreadyEmpty) total = 0;
      held.view?.onForgetAll?.();
      if (!alreadyEmpty) {
        await vi.waitFor(() => expect(held.view?.forgetAllPreview?.revision).toBe(revision));
        held.view?.onConfirmForgetAll?.();
      }
      await vi.waitFor(() => {
        expect(held.view?.waiting).toMatchObject({ total: 0, offset: 0, items: [] });
        expect(held.view?.error).toBe("");
        expect(held.view?.forgetAllPreview).toBeUndefined();
        if (!alreadyEmpty) expect(held.sync).toHaveBeenCalledWith("local");
      });
      expect(requests.filter((value) => value === "forget_all")).toHaveLength(alreadyEmpty ? 0 : 1);
    } finally {
      releaseHistory?.();
      dispose();
    }
  },
);

it("refreshes undo eligibility after deleting a reference from a shared playlist", async () => {
  held.request.mockReset();
  const reference = "track:@phemios/local/missing";
  const summary = { annotations: 0, plays: 0, counts: 0, relations: 0, playlists: 1, scrobbles: 0 };
  let forgotten = false;
  held.request.mockImplementation(
    async (
      path: string,
      query: { view?: string },
      _method: string,
      body: { action: string } | null,
    ) => {
      if (path === "/api/v1/status")
        return { capabilities: ["personal_reattachments_v1", "personal_reattachment_forget_v1"] };
      if (body) {
        forgotten ||= body.action === "forget";
        return { from: reference, applied: forgotten, revision: "0123456789abcdef", summary };
      }
      const history = query.view === "history";
      const items = history
        ? [
            {
              id: 1,
              from: reference,
              to: "track:@phemios/local/restored",
              at: 1,
              undone_at: null,
              can_undo: !forgotten,
            },
          ]
        : forgotten
          ? []
          : [{ reference, title: "Missing", summary }];
      return { view: query.view, offset: 0, limit: 50, total: items.length, items };
    },
  );
  const dispose = createRoot((dispose) => {
    PersonalReattachments();
    return dispose;
  });
  try {
    await vi.waitFor(() => expect(held.view?.history?.items[0]?.can_undo).toBe(true));
    const row = held.view!.waiting!.items[0]!;
    held.view?.onForget?.(row);
    await vi.waitFor(() => expect(held.view?.forgetPreview?.reference).toBe(reference));
    held.view?.onConfirmForget?.(row);
    await vi.waitFor(() => expect(held.view?.waiting?.total).toBe(0));
    await vi.waitFor(() => expect(held.view?.history?.items[0]?.can_undo).toBe(false));
  } finally {
    dispose();
  }
});

import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { MusicEntityView } from "../components/MusicEntityView";
import type { AccountSession } from "../library/server";
import { MusicEntityPage } from "./MusicEntityPage";

const held = vi.hoisted(() => ({
  view: undefined as Parameters<typeof MusicEntityView>[0] | undefined,
  policy: (): string => "",
  available: (): boolean => true,
  request: vi.fn(),
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
}));
vi.mock("../library/context", () => {
  const session: AccountSession = {
    server: "https://music.example",
    account: { id: "tester", username: "tester", role: "user" },
  };
  return {
    useLibrary: () => ({
      sessionFor: () => session,
      parental: { viewScope: () => held.policy(), available: () => held.available() },
    }),
  };
});
vi.mock("../platform/desktop", () => ({ requestAede: held.request }));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/MusicEntityView", () => ({
  MusicEntityView: (props: Parameters<typeof MusicEntityView>[0]) => {
    held.view = props;
  },
}));

it("recovers an emptied page and reads fresh participations when visibility changes", async () => {
  const reference = "artist:@phemios/local/member";
  const [policy, setPolicy] = createSignal("before");
  const [available, setAvailable] = createSignal(true);
  held.policy = policy;
  held.available = available;
  let total = 51;
  let finish: (() => void) | undefined;
  held.request.mockImplementation(async (path: string, query: Record<string, string>) => {
    if (path === "/api/v1/status") return { capabilities: ["member_participations"] };
    const offset = Number(query.offset);
    const result = {
      reference: query.ref,
      title: "Member",
      mbid: null,
      groups: [],
      participations: {
        offset,
        limit: 50,
        total,
        items: Array.from({ length: Math.min(50, Math.max(0, total - offset)) }, (_, i) => ({
          kind: "track",
          reference: `track:@phemios/local/${offset + i}`,
          title: `Track ${offset + i}`,
          detail: "Album",
        })),
      },
    };
    if (offset === 50 && result.participations.total === 51)
      await new Promise<void>((resolve) => (finish = resolve));
    return result;
  });
  const dispose = createRoot((dispose) => {
    MusicEntityPage({ kind: "participations", reference });
    return dispose;
  });
  try {
    const page = () => held.view?.entity.participations;
    await vi.waitFor(() => expect(page()?.total).toBe(51));
    total = 49;
    held.view?.onOffset?.(50);
    await vi.waitFor(() => {
      expect(page()?.total).toBe(49);
      expect(page()?.offset).toBe(0);
    });

    total = 51;
    held.view?.onOffset?.(50);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    total = 1;
    setPolicy("after");
    await vi.waitFor(() => expect(page()?.total).toBe(1));
    finish?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(page()?.total).toBe(1);
    expect(page()?.offset).toBe(0);

    const requests = held.request.mock.calls.length;
    setAvailable(false);
    setPolicy("unverified");
    await Promise.resolve();
    expect(held.request).toHaveBeenCalledTimes(requests);

    total = 2;
    setAvailable(true);
    setPolicy("verified");
    await vi.waitFor(() => expect(page()?.total).toBe(2));
  } finally {
    finish?.();
    dispose();
  }
});

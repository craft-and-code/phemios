import { afterEach, expect, it, vi } from "vitest";
import { publicText, boundedBody } from "./public-http";
afterEach(() => vi.unstubAllGlobals());
it("does not dispatch an already canceled public request even if the transport ignores its signal", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response("retired"));
  vi.stubGlobal("fetch", fetcher);
  const controller = new AbortController();
  controller.abort();
  await expect(publicText("https://feeds.example/rss", controller.signal)).rejects.toThrow(
    "annulée",
  );
  expect(fetcher).not.toHaveBeenCalled();
});
it("discards and closes a late response when cancellation won before its arrival", async () => {
  let finish!: (response: Response) => void;
  const fetcher = vi.fn(
    () =>
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
  );
  vi.stubGlobal("fetch", fetcher);
  const controller = new AbortController(),
    pending = publicText("https://feeds.example/rss", controller.signal);
  controller.abort();
  const response = new Response("retired"),
    cancel = vi.spyOn(response.body!, "cancel");
  finish(response);
  await expect(pending).rejects.toThrow("annulée");
  expect(cancel).toHaveBeenCalledOnce();
});
it("cancels an HTTP refusal body without consuming arbitrary error data", async () => {
  const response = new Response("server error", { status: 503 }),
    cancel = vi.spyOn(response.body!, "cancel");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(response));
  await expect(publicText("https://feeds.example/rss")).rejects.toThrow("503");
  expect(cancel).toHaveBeenCalledOnce();
});

it("bounds response bytes even without content-length and cancels oversized streams", async () => {
  expect(await boundedBody(new Response("abcd"), 4)).toEqual(new TextEncoder().encode("abcd"));
  await expect(boundedBody(new Response("abcde"), 4)).rejects.toThrow("volumineuse");
  await expect(
    boundedBody(new Response("a", { headers: { "content-length": "999" } }), 4),
  ).rejects.toThrow("volumineuse");
});

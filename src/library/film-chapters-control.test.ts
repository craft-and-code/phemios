import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn(), getRuntimeInfo: vi.fn() }));
import { createFilmChapters } from "./film-chapters-control";
import { getRuntimeInfo, requestAede } from "../platform/desktop";
import type { AccountSession } from "./server";

const reference = "track:@phemios/local/concert.mkv";
const owner = { account: { role: "admin" } } as AccountSession;
const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};
let stop: (() => void) | undefined;
afterEach(() => stop?.());

/** An engine that refuses reads while a scan holds its stores. */
async function fixture(scan = vi.fn(async () => {})) {
  const engine = { personal: false, split: false, scanning: false };
  vi.mocked(getRuntimeInfo).mockResolvedValue({ capabilities: ["film_chapters_v1"] } as never);
  vi.mocked(requestAede).mockImplementation(async (path, _query, method, body) => {
    if (path === "/api/v1/status") return { capabilities: ["film_chapters_v1"] };
    if (method === "POST") {
      engine.split = (body as { split: boolean }).split;
      engine.scanning = true;
      return { saved: true, scan_required: true };
    }
    if (engine.scanning) throw new Error("busy");
    const { personal, split } = engine;
    const film = { reference, name: "concert.mkv", chapters: 3, named: 3, listed: false };
    return { reference, items: [{ ...film, personal, split }] };
  });
  const control = createRoot((dispose) => {
    stop = dispose;
    const [scope] = createSignal({ reference, owner });
    return createFilmChapters({ scope, scan });
  });
  await settle();
  return { control, engine, scan };
}

it("notices a rating given after the page was opened", async () => {
  const { control, engine } = await fixture();
  expect(control.films()[0]?.personal).toBe(false);
  engine.personal = true;
  expect((await control.check(control.films()[0]!))?.personal).toBe(true);
  expect(control.films()[0]?.personal).toBe(true);
});

it("shows the saved choice while the scan keeps the stores busy", async () => {
  const { control, scan } = await fixture();
  await control.split(control.films()[0]!, true);
  await settle();
  expect(scan).toHaveBeenCalledWith(reference);
  expect(control.films()[0]?.split).toBe(true);
  expect(control.error()).toBe("");
  expect(control.result()).toMatchObject({ failed: false });
  expect(control.busy()).toBe(false);
});

it("keeps the saved choice when the scan does not start", async () => {
  const { control } = await fixture(vi.fn(async () => Promise.reject(new Error("refused"))));
  await control.split(control.films()[0]!, true);
  expect(control.films()[0]?.split).toBe(true);
  expect(control.result().failed).toBe(true);
  expect(control.result().message).toContain("refused");
});

it("changes nothing when the facts cannot be read again", async () => {
  const { control, engine } = await fixture();
  engine.scanning = true;
  expect(await control.check(control.films()[0]!)).toBeUndefined();
  expect(control.films()).toHaveLength(1);
  expect(control.result()).toEqual({ message: "busy", failed: true });
});

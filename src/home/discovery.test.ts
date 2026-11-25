import { createRoot, createSignal } from "solid-js";
import { it, expect, vi, beforeEach } from "vitest";
import { createHomeRandom } from "./discovery";
import { demandPage } from "../library/catalogue-request";
import { requestAede } from "../platform/desktop";
import type { useLibrary } from "../library/context";
import type { HomeRandomKind } from "./settings";
vi.mock("../library/catalogue-request", () => ({ demandPage: vi.fn() }));
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn() }));
function fixture() {
  let dispose!: () => void;
  const value = createRoot((stop) => {
    dispose = stop;
    const [owner, setOwner] = createSignal<unknown>({ account: { id: "alice" } }),
      [kind, setKind] = createSignal<HomeRandomKind>("album");
    const startReference = vi.fn(),
      library = {
        session: owner,
        source: () => "local",
        parental: { viewScope: () => "policy", radioAllowed: () => true },
        publicSnapshot: () => ({ scannedAt: 7, catalogueOnDemand: { revision: "1" } }),
        player: { startReference },
        radio: { start: vi.fn() },
      } as unknown as ReturnType<typeof useLibrary>;
    return {
      random: createHomeRandom(library, kind),
      setOwner,
      setKind,
      startReference,
      owner: owner(),
    };
  });
  return { ...value, dispose };
}
beforeEach(() => vi.clearAllMocks());
it("plays the selected catalogue kind through the existing player after the dice finishes", async () => {
  const f = fixture();
  try {
    vi.mocked(demandPage).mockResolvedValue({
      items: [{ reference: "release:@phemios/local/one" }],
      total: 1,
    } as Awaited<ReturnType<typeof demandPage>>);
    await f.random.play(Promise.resolve());
    expect(demandPage).toHaveBeenCalledWith(
      "albums",
      "local",
      f.owner,
      expect.anything(),
      {},
      0,
      50,
    );
    expect(f.startReference).toHaveBeenCalledWith("release:@phemios/local/one");
    expect(f.random.busy()).toBe(false);
  } finally {
    f.dispose();
  }
});
it("retires the dice before any request when the account changes and refuses overlapping launches", async () => {
  const f = fixture();
  let finish!: () => void;
  try {
    const pending = f.random.play(
      new Promise<void>((done) => {
        finish = done;
      }),
    );
    expect(f.random.busy()).toBe(true);
    await f.random.play(Promise.resolve());
    expect(demandPage).not.toHaveBeenCalled();
    f.setOwner({ account: { id: "bob" } });
    finish();
    await pending;
    expect(demandPage).not.toHaveBeenCalled();
    expect(f.startReference).not.toHaveBeenCalled();
    expect(f.random.busy()).toBe(false);
  } finally {
    f.dispose();
  }
});
it("reports empty selections and empty favourite radios without starting other media", async () => {
  const f = fixture();
  try {
    vi.mocked(demandPage).mockResolvedValue({ items: [], total: 0, browse: new Map() } as Awaited<
      ReturnType<typeof demandPage>
    >);
    await f.random.play(Promise.resolve());
    expect(f.random.error()).toContain("Aucun élément");
    f.setKind("radio");
    vi.mocked(requestAede).mockResolvedValue({ values: {} });
    await f.random.play(Promise.resolve());
    expect(f.random.error()).toContain("favoris");
    expect(f.startReference).not.toHaveBeenCalled();
  } finally {
    f.dispose();
  }
});

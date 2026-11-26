import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createArtworkReview } from "./artwork-review";
const row = { reference: "artist:example", name: "Example Artist" };
const response = {
  candidate: "a".repeat(64),
  preview: { bytes: [137, 80, 78, 71], mime: "image/png", ttl_seconds: 600 },
  origin: { provider: "manual" },
};
function setup() {
  const [scope, setScope] = createSignal<object | false>({});
  const request = vi.fn().mockResolvedValue(response),
    saved = vi.fn().mockResolvedValue(undefined);
  let dispose!: () => void;
  const review = createRoot((cleanup) => {
    dispose = cleanup;
    return createArtworkReview(scope, request, saved);
  });
  return { review, request, saved, setScope, dispose };
}
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
it("only confirms the engine candidate after the explicit check and never uploads its preview", async () => {
  const f = setup();
  try {
    await f.review.search(row, "portrait");
    expect(f.review.candidate()?.reference).toBe(row.reference);
    expect(f.request).toHaveBeenCalledTimes(1);
    expect(f.saved).not.toHaveBeenCalled();
    f.request.mockResolvedValue({ provider: "manual" });
    await f.review.review(true);
    expect(f.request.mock.calls[1]?.[1]).toEqual({
      reference: row.reference,
      kind: "portrait",
      candidate: "a".repeat(64),
      accept: true,
    });
    expect(f.review.candidate()).toBeUndefined();
    expect(f.saved).toHaveBeenCalledTimes(1);
  } finally {
    f.dispose();
  }
});
it("rejects without a save and revokes the temporary image", async () => {
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const f = setup();
  try {
    await f.review.search(row, "background");
    const url = f.review.candidate()!.url;
    f.request.mockResolvedValue(null);
    await f.review.review(false);
    expect(f.review.candidate()).toBeUndefined();
    expect(f.saved).not.toHaveBeenCalled();
    expect(revoke).toHaveBeenCalledWith(url);
  } finally {
    f.dispose();
  }
});
it("preserves a candidate after a refused confirmation, but expires it even after that retry", async () => {
  vi.useFakeTimers();
  const f = setup();
  try {
    await f.review.search(row, "portrait");
    f.request.mockRejectedValue(Error("Store busy"));
    await f.review.review(true);
    expect(f.review.error()).toContain("Store busy");
    expect(f.review.candidate()).toBeDefined();
    vi.advanceTimersByTime(600001);
    expect(f.review.candidate()).toBeUndefined();
    expect(f.review.message()).toContain("expiré");
  } finally {
    f.dispose();
  }
});
it("ignores a late image and releases a displayed image when the account or category changes", async () => {
  const f = setup();
  let resolve!: (value: unknown) => void;
  f.request.mockImplementation(() => new Promise((yes) => (resolve = yes)));
  try {
    const pending = f.review.search(row, "portrait");
    f.setScope({});
    resolve(response);
    await pending;
    expect(f.review.candidate()).toBeUndefined();
    f.request.mockResolvedValue(response);
    await f.review.search(row, "portrait");
    expect(f.review.candidate()).toBeDefined();
    f.setScope(false);
    expect(f.review.candidate()).toBeUndefined();
  } finally {
    f.dispose();
  }
});
it("does not allow a second confirmation after a committed save whose list refresh failed", async () => {
  const f = setup();
  try {
    await f.review.search(row, "logo");
    f.request.mockResolvedValue({ provider: "manual" });
    f.saved.mockRejectedValue(Error("Refresh failed"));
    await f.review.review(true);
    expect(f.review.candidate()).toBeUndefined();
    expect(f.review.error()).toContain("Image enregistrée");
    await f.review.review(true);
    expect(f.request).toHaveBeenCalledTimes(2);
  } finally {
    f.dispose();
  }
});
it("refuses malformed candidates and keeps Discogs authentication refusals actionable", async () => {
  const f = setup();
  try {
    f.request.mockResolvedValue({ ...response, candidate: "invalid" });
    await f.review.search(row, "logo");
    expect(f.review.candidate()).toBeUndefined();
    expect(f.review.error()).toContain("invalide");
    f.request.mockResolvedValue({
      discogs_url: "https://www.discogs.com/label/42",
      discogs_status: "authentication_required",
    });
    await f.review.search({ reference: "label:example", name: "Example Label" }, "logo");
    expect(f.review.message()).toContain("jeton personnel");
    expect(f.review.discogs()?.reference).toBe("label:example");
  } finally {
    f.dispose();
  }
});

it("keeps an unsaved preview when the engine returns null instead of a confirmation", async () => {
  const f = setup();
  try {
    await f.review.search(row, "portrait");
    f.request.mockResolvedValue(null);
    await f.review.review(true);
    expect(f.review.candidate()).toBeDefined();
    expect(f.review.error()).toContain("invalide");
    expect(f.saved).not.toHaveBeenCalled();
  } finally {
    f.dispose();
  }
});

import { expect, it, vi } from "vitest";
import { discogsLabelLogo, rememberDiscogsLabelLogo } from "./discogs-label-logo";
import type { AccountSession } from "./server";

it("scopes Discogs previews to the exact account and removes the object URL when it expires", () => {
  vi.useFakeTimers();
  const revoke = vi.spyOn(URL, "revokeObjectURL");
  const session: AccountSession = {
    server: "https://engine.example",
    account: { id: "owner", username: "Owner", role: "admin" },
  };
  const reference = "label:example";
  const source = "https://www.discogs.com/label/42";
  const data = { bytes: [137, 80, 78, 71], mime: "image/png", ttl_seconds: 3600 };
  try {
    rememberDiscogsLabelLogo(reference, session, source, data);
    const logo = discogsLabelLogo(reference, session);
    expect(logo?.source).toBe(source);
    expect(logo?.url).toMatch(/^blob:/);
    expect(discogsLabelLogo(reference, { ...session })).toBeUndefined();
    expect(discogsLabelLogo("label:other", session)).toBeUndefined();
    expect(() =>
      rememberDiscogsLabelLogo(reference, session, source, { ...data, ttl_seconds: 3601 }),
    ).toThrow();
    vi.advanceTimersByTime(3600 * 1000);
    expect(discogsLabelLogo(reference, session)).toBeUndefined();
    expect(revoke).toHaveBeenCalledWith(logo?.url);
  } finally {
    revoke.mockRestore();
    vi.useRealTimers();
  }
});

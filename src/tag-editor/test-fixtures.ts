import { createRoot, createSignal } from "solid-js";
import { vi } from "vitest";
import type { AccountSession } from "../library/server";
import { createTagEditor } from "./controller";
export const owner: AccountSession = {
  server: "https://library.example",
  nativeSession: "fixture-session",
  account: { id: "local", username: "operator", role: "admin" },
};
export const reference = "track:@phemios/local/one";
export const original = {
  revision: "a".repeat(64),
  format: "VorbisComments",
  fields: {
    title: ["Original"],
    artist: ["Fixture artist"],
    album: ["Fixture album"],
    track: ["1/2"],
    disc: ["1/1"],
    "extra:ISRC": ["XXABC0000001"],
  },
  available: ["extra:ISRC"],
};
export function fixture(cached = false) {
  let dispose!: () => void;
  const result = createRoot((end) => {
    dispose = end;
    const [account, setAccount] = createSignal<AccountSession | undefined>(owner);
    const request = vi.fn(async (path: string, _body: unknown): Promise<unknown> =>
      path.endsWith("/read")
        ? {
            items: [
              {
                reference: "track:one",
                file_name: "one.flac",
                snapshot: structuredClone(original),
              },
            ],
            errors: [],
            requires_approval: false,
          }
        : { items: [], rescan_required: true },
    );
    const rescan = vi.fn(async () => {});
    return {
      editor: createTagEditor({
        scope: () => ({ source: "local", owner: account() }),
        request,
        ...(cached ? { cached: async () => true } : {}),
        rescan,
      }),
      request,
      rescan,
      setAccount,
    };
  });
  return { ...result, dispose };
}

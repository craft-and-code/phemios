import "./media-capture-client.js";
// The native CSP admits app-owned scripts, not data: worklet modules.
import moduleUrl from "./media-pcm-worklet.js?url&no-inline";
export type PcmPacket = {
  token: string;
  voice: string;
  sequence: number;
  active: boolean;
  route: "main" | "embedded";
  samples: number[];
};
export type PcmCapture = {
  token: string;
  rate: number;
  route: "main" | "embedded";
  initial: number[];
};
export type PcmRelay = {
  token: string;
  submit: (packet: unknown) => void;
  error: () => void;
  registerPark?: (park: () => Promise<void>) => () => void;
};
interface Graph {
  prime: (signal: AbortSignal) => Promise<number[]>;
  park: () => Promise<void>;
  setToken: (value: string) => void;
  attach: (element: HTMLMediaElement) => Promise<() => void>;
  close: () => Promise<void>;
}
declare global {
  var __phemiosCreatePcmCapture: (options: {
    moduleUrl?: string;
    moduleText?: string;
    route: "main" | "embedded";
    packet: (packet: PcmPacket) => void;
    error: () => void;
    compatibility?: boolean;
  }) => Promise<Graph>;
}
/** Validate a public-player packet before it can enter the account-owned native bridge. */
export function pcmPacket(raw: unknown): raw is PcmPacket {
  const p = raw as PcmPacket | null;
  return (
    !!p &&
    typeof p === "object" &&
    typeof p.token === "string" &&
    /^[a-f0-9]{32}$/.test(p.token) &&
    typeof p.voice === "string" &&
    /^[a-zA-Z0-9-]{1,64}$/.test(p.voice) &&
    Number.isSafeInteger(p.sequence) &&
    p.sequence > 0 &&
    typeof p.active === "boolean" &&
    ["main", "embedded"].includes(p.route) &&
    Array.isArray(p.samples) &&
    p.samples.length > 0 &&
    p.samples.length <= 8192 &&
    p.samples.length % 2 === 0 &&
    p.samples.every((v) => typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e12)
  );
}
/** A real zero-worklet block admits the decoded input before the native output opens. */
export const createPcmGraph = (packet: (packet: PcmPacket) => void, error: () => void) =>
  globalThis.__phemiosCreatePcmCapture({ moduleUrl, route: "main", packet, error });

/** Await only the exact selected public frame; an unacknowledged stop cannot admit original output. */
export function createPcmParking() {
  const pending = new Map<string, { resolve: () => void; reject: (error: unknown) => void }>();
  return {
    park(token: string, send: () => void) {
      return new Promise<void>((resolve, reject) => {
        pending.get(token)?.reject(Error("Superseded media suspension"));
        const signal = AbortSignal.timeout(3000);
        const abort = () => {
          pending.delete(token);
          reject(signal.reason);
        };
        const finish = (error?: unknown) => {
          signal.removeEventListener("abort", abort);
          pending.delete(token);
          if (error) reject(error);
          else resolve();
        };
        pending.set(token, { resolve: () => finish(), reject: (error) => finish(error) });
        signal.addEventListener("abort", abort, { once: true });
        send();
      });
    },
    acknowledge(token: unknown) {
      if (typeof token === "string") pending.get(token)?.resolve();
    },
    dispose() {
      for (const entry of pending.values()) entry.reject(Error("Retired media frame"));
      pending.clear();
    },
  };
}

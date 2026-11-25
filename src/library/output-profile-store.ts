import { t } from "../i18n";
export type ListeningPolicy = "dsp" | "without-effects" | "dop" | "bit-perfect";
export type ProfileBinding = { device: string; id: string; policy: ListeningPolicy };
export interface OutputProfileData {
  version: 1;
  bindings: ProfileBinding[];
  policies?: { id: string; policy: ListeningPolicy }[];
  fallback?: { id: string; policy: ListeningPolicy };
  last?: { device: string; policy: ListeningPolicy };
}
export const physicalOutput = (id: string) => id.replace(/^@(dop|integer)\//, "");
const text = (v: unknown, max: number) =>
  typeof v === "string" && v.length > 0 && v.length <= max && !/\p{Cc}/u.test(v);
const policy = (v: unknown): v is ListeningPolicy =>
  typeof v === "string" && ["dsp", "without-effects", "dop", "bit-perfect"].includes(v);
/** Machine/account-local references only. Native preset storage owns full IR/profile documents. */
export function parseOutputProfiles(raw: string | null): OutputProfileData {
  if (raw === null) return { version: 1, bindings: [] };
  if (raw.length > 32768) throw Error(t("Profils de sortie invalides."));
  const v = JSON.parse(raw) as OutputProfileData;
  if (
    !v ||
    v.version !== 1 ||
    !Array.isArray(v.bindings) ||
    v.bindings.length > 64 ||
    Object.keys(v).some(
      (k) => !["version", "bindings", "policies", "fallback", "last"].includes(k),
    ) ||
    v.bindings.some(
      (b) =>
        !b ||
        !text(b.device, 4096) ||
        b.device.startsWith("@") ||
        !text(b.id, 120) ||
        !policy(b.policy) ||
        Object.keys(b).some((k) => !["device", "id", "policy"].includes(k)),
    ) ||
    new Set(v.bindings.map((b) => b.device)).size !== v.bindings.length ||
    (v.policies !== undefined &&
      (!Array.isArray(v.policies) ||
        v.policies.length > 256 ||
        v.policies.some(
          (p) =>
            !p ||
            !text(p.id, 120) ||
            !policy(p.policy) ||
            Object.keys(p).some((k) => !["id", "policy"].includes(k)),
        ) ||
        new Set(v.policies.map((p) => p.id)).size !== v.policies.length)) ||
    (v.fallback !== undefined &&
      (!v.fallback ||
        !text(v.fallback.id, 120) ||
        !policy(v.fallback.policy) ||
        Object.keys(v.fallback).some((k) => !["id", "policy"].includes(k)))) ||
    (v.last !== undefined &&
      (!v.last ||
        typeof v.last.device !== "string" ||
        v.last.device.length > 4096 ||
        /\p{Cc}/u.test(v.last.device) ||
        !policy(v.last.policy) ||
        Object.keys(v.last).some((k) => !["device", "policy"].includes(k))))
  )
    throw Error(t("Profils de sortie invalides."));
  return v;
}
export function outputRoute(device: string, mode: ListeningPolicy): string {
  const base = physicalOutput(device);
  return mode === "dop" ? `@dop/${base}` : mode === "bit-perfect" ? `@integer/${base}` : base;
}

import { createRoot, createSignal } from "solid-js";
import { expect, it } from "vitest";
import { createPreferredCovers, parsePreferredCovers } from "./preferred-covers";
import { diagnosticOwner } from "./diagnostic-read-test-fixtures";
const a = "release:@phemios/local/a",
  b = "release:@phemios/local/b";
const answer = { items: [{ reference: a, preferred: b }] };
it("accepts only bounded direct same-source cover aliases", () => {
  expect(parsePreferredCovers(answer, "local").get(a)).toBe(b);
  for (const raw of [
    {},
    { items: [{ reference: a, preferred: a }] },
    {
      items: [
        { reference: a, preferred: b },
        { reference: b, preferred: a },
      ],
    },
    {
      items: [
        { reference: a, preferred: b },
        { reference: a, preferred: b },
      ],
    },
    { items: [{ reference: a, preferred: "release:@phemios/server/b" }] },
  ])
    expect(() => parsePreferredCovers(raw, "local")).toThrow();
});
it("retires the previous account's cover and ignores its late response", async () => {
  let resolve!: (v: unknown) => void;
  const pending = new Promise<unknown>((yes) => (resolve = yes));
  const first = diagnosticOwner("first"),
    second = diagnosticOwner("second");
  const [owner, setOwner] = createSignal(first);
  let dispose!: () => void;
  const covers = createRoot((cleanup) => {
    dispose = cleanup;
    return createPreferredCovers(
      (source) =>
        source === "local" ? { owner: owner(), revision: "r", stamp: "s", policy: null } : false,
      async (_source, held) => (held === first ? pending : { items: [] }),
    );
  });
  try {
    setOwner(second);
    resolve(answer);
    for (let i = 0; i < 15; i++) await Promise.resolve();
    expect(covers.reference(a, "cover")).toBe(a);
    expect(covers.entries()).toEqual([]);
    expect(covers.error()).toBe("");
  } finally {
    dispose();
  }
});
it("uses aliases for covers only and withdraws them immediately at logout", async () => {
  const [signed, setSigned] = createSignal(true),
    held = diagnosticOwner("local");
  let dispose!: () => void;
  const covers = createRoot((cleanup) => {
    dispose = cleanup;
    return createPreferredCovers(
      (source) =>
        source === "local" && signed()
          ? { owner: held, revision: "r", stamp: "s", policy: null }
          : false,
      async () => answer,
    );
  });
  try {
    for (let i = 0; i < 15; i++) await Promise.resolve();
    expect(covers.reference(a, "cover")).toBe(b);
    expect(covers.reference(a, "background")).toBe(a);
    setSigned(false);
    expect(covers.reference(a, "cover")).toBe(a);
  } finally {
    dispose();
  }
});

it("reports a failed post-save cover refresh instead of confirming stale artwork", async () => {
  const owner = diagnosticOwner("local");
  let fail = false,
    dispose!: () => void;
  const covers = createRoot((cleanup) => {
    dispose = cleanup;
    return createPreferredCovers(
      (source) => (source === "local" ? { owner, revision: "r", stamp: "s", policy: null } : false),
      async () => {
        if (fail) throw Error("Cover mapping unavailable");
        return answer;
      },
    );
  });
  try {
    for (let i = 0; i < 15; i++) await Promise.resolve();
    expect(covers.reference(a, "cover")).toBe(b);
    fail = true;
    await expect(covers.refresh("local")).rejects.toThrow("Cover mapping unavailable");
  } finally {
    dispose();
  }
});

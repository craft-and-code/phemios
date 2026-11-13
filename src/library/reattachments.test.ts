import { expect, it } from "vitest";
import { recoveryForgetAll, recoveryPage, recoveryPreview } from "./reattachments";
const summary = { annotations: 1, plays: 0, counts: 0, relations: 0, playlists: 0, scrobbles: 0 };
const from = "track:@phemios/local/old",
  to = "track:@phemios/local/new";
it("admits only complete source-bound pages and same-kind destinations", () => {
  const row = {
    view: "waiting",
    total: 1,
    offset: 0,
    limit: 50,
    items: [{ reference: from, title: "Moved track", summary }],
  };
  expect(recoveryPage(row, "waiting", 0, "local").total).toBe(1);
  expect(() => recoveryPage(row, "waiting", 0, "server")).toThrow();
  expect(() => recoveryPage({ ...row, total: 2 }, "waiting", 0, "local")).toThrow();
  expect(() =>
    recoveryPage({ ...row, items: [...row.items, ...row.items], total: 2 }, "waiting", 0, "local"),
  ).toThrow();
  const candidates = {
    ...row,
    view: "candidates",
    items: [{ reference: to, title: "New", detail: "Album" }],
  };
  expect(recoveryPage(candidates, "candidates", 0, "local", from).items).toHaveLength(1);
  expect(() =>
    recoveryPage(
      {
        ...candidates,
        items: [{ reference: to.replace("track:", "release:"), title: "New", detail: "" }],
      },
      "candidates",
      0,
      "local",
      from,
    ),
  ).toThrow();
});
it("binds confirmations to exact intent and distinguishes preview from saved writes", () => {
  const preview = {
    from,
    to,
    id: null,
    undo: false,
    applied: false,
    revision: "0123456789abcdef",
    summary,
  };
  expect(recoveryPreview(preview, { from, to }).summary.annotations).toBe(1);
  expect(
    recoveryPreview({ ...preview, summary: { ...summary, future_count: 4 } }, { from, to }).summary,
  ).toEqual(summary);
  expect(() => recoveryPreview(preview, { from, to }, true)).toThrow();
  expect(() => recoveryPreview({ ...preview, to: from }, { from, to })).toThrow();
  expect(() =>
    recoveryPreview({ ...preview, id: 4, undo: true, from: "wrong" }, { id: 4 }),
  ).toThrow();
  expect(recoveryPreview({ ...preview, id: 4, undo: true }, { id: 4 }).undo).toBe(true);
  expect(() =>
    recoveryPreview({ ...preview, summary: { ...summary, plays: -1 } }, { from, to }),
  ).toThrow();
});

it("requires a bulk deletion acknowledgement to match the confirmed inventory", () => {
  const raw = { total: 51, applied: false, revision: "0123456789abcdef", summary };
  const preview = recoveryForgetAll(raw);
  const saved = { ...raw, applied: true };
  expect(recoveryForgetAll(saved, preview)).toEqual(preview);
  expect(() => recoveryForgetAll(saved)).toThrow();
  expect(() => recoveryForgetAll(raw, preview)).toThrow();
  expect(() => recoveryForgetAll({ ...saved, total: 50 }, preview)).toThrow();
  expect(() => recoveryForgetAll({ ...saved, revision: "abcdef0123456789" }, preview)).toThrow();
  expect(() =>
    recoveryForgetAll({ ...saved, summary: { ...summary, plays: 1 } }, preview),
  ).toThrow();
  expect(recoveryForgetAll({ ...raw, total: 0 }).total).toBe(0);
});

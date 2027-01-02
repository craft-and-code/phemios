import { expect, it, vi } from "vitest";
vi.mock("../platform/desktop", () => ({ requestAede: vi.fn(), getRuntimeInfo: vi.fn() }));
import { requestAede } from "../platform/desktop";
import {
  contributeTracks,
  mayOfferKnownTracks,
  parseContributionPage,
  sendContribution,
  type ContributionStatus,
} from "./acoustid-contribution";
import type { AccountSession } from "./server";

const page = () => ({
  offset: 0,
  size: 100,
  total: 1,
  sent: 2,
  known: 3,
  no_fingerprint: 4,
  no_recording: 5,
  shared_source: 6,
  items: [
    {
      reference: "track:a",
      title: "Overture",
      artist: null,
      album: "Shoreline",
      duration_ms: 1000,
      recording_id: "one",
      acoustid_recording_id: "two",
    },
  ],
});
const owner = { account: { role: "admin" } } as AccountSession;
const references = Array.from({ length: 25 }, (_, at) => `track:${at}`);
const accept = (batch: string[]) =>
  Promise.resolve(batch.map((): ContributionStatus => "accepted"));

it("reads the offered tracks and why the others are left out", () => {
  const read = parseContributionPage(page(), 0);
  expect(read).toMatchObject({ total: 1, sent: 2, noFingerprint: 4, sharedSource: 6 });
  expect(read.items[0]).toMatchObject({ artist: null, recording: "one", conflict: "two" });
  for (const raw of [
    null,
    { ...page(), offset: 100 },
    { ...page(), total: 0 },
    { ...page(), sent: -1 },
    { ...page(), items: [{ ...page().items[0], recording_id: null }] },
  ])
    expect(() => parseContributionPage(raw, 0)).toThrow();
});

it("points to the lookup only while AcoustID has not been asked", () => {
  const read = (changes: object) => parseContributionPage({ ...page(), ...changes }, 0);
  const unasked = { ...page().items[0], acoustid_recording_id: null };
  expect(mayOfferKnownTracks(read({ known: 0, items: [unasked] }))).toBe(true);
  expect(mayOfferKnownTracks(read({ known: 1, items: [unasked] }))).toBe(false);
  expect(mayOfferKnownTracks(read({ known: 0 }))).toBe(false);
  expect(mayOfferKnownTracks(read({ known: 0, total: 0, items: [] }))).toBe(false);
});

it("refuses a result about other tracks or with an unknown state", async () => {
  vi.mocked(requestAede).mockResolvedValue({
    items: [{ reference: "track:a", status: "accepted" }],
  });
  await expect(sendContribution("local", owner, ["track:a"])).resolves.toEqual(["accepted"]);
  await expect(sendContribution("local", owner, ["track:b"])).rejects.toThrow();
  await expect(sendContribution("local", owner, ["track:a", "track:b"])).rejects.toThrow();
  vi.mocked(requestAede).mockResolvedValue({ items: [{ reference: "track:a", status: "maybe" }] });
  await expect(sendContribution("local", owner, ["track:a"])).rejects.toThrow();
});

it("sends each track once in small batches", async () => {
  const send = vi.fn(accept);
  const progress = vi.fn();
  const outcome = await contributeTracks({ references, send, proceed: () => true, progress });
  expect(send.mock.calls.map(([batch]) => batch.length)).toEqual([10, 10, 5]);
  expect(send.mock.calls.flatMap(([batch]) => batch)).toEqual(references);
  expect(progress.mock.calls).toEqual([[10], [20], [25]]);
  expect(outcome).toMatchObject({ error: "", stopped: false });
});

it("stops between batches and keeps what was already accepted", async () => {
  const send = vi.fn(accept);
  const outcome = await contributeTracks({
    references,
    send,
    proceed: () => send.mock.calls.length < 1,
    progress: () => {},
  });
  expect(send).toHaveBeenCalledTimes(1);
  expect(outcome.stopped).toBe(true);
  expect(outcome.results).toHaveLength(10);
});

it("does not repeat or continue after a failed batch", async () => {
  const send = vi.fn(accept).mockImplementationOnce(accept).mockRejectedValueOnce(Error("refused"));
  const outcome = await contributeTracks({
    references,
    send,
    proceed: () => true,
    progress: () => {},
  });
  expect(send).toHaveBeenCalledTimes(2);
  expect(outcome).toMatchObject({ error: "refused", stopped: false });
  expect(outcome.results).toHaveLength(10);
});

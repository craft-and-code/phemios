import { createRoot, createSignal } from "solid-js";
import { expect, it, vi } from "vitest";
import type { MusicEntityView } from "../components/MusicEntityView";
import type { RecordingCover } from "../components/RecordingCover";
import type { AccountSession } from "../library/server";
import { MusicEntityPage } from "./MusicEntityPage";

const held = vi.hoisted(() => ({
  view: undefined as Parameters<typeof MusicEntityView>[0] | undefined,
  cover: undefined as Parameters<typeof RecordingCover>[0] | undefined,
  policy: (): string => "",
  available: (): boolean => true,
  request: vi.fn(),
  albums: [] as { reference: string; title: string }[],
  snapshot: undefined as import("../library/server").Snapshot | undefined,
}));
vi.mock("solid-js/web", async (original) => ({
  ...(await original<typeof import("solid-js/web")>()),
  delegateEvents: () => {},
}));
vi.mock("../library/context", () => {
  const session: AccountSession = {
    server: "https://music.example",
    account: { id: "tester", username: "tester", role: "user" },
  };
  return {
    useLibrary: () => ({
      sessionFor: () => session,
      albums: () => held.albums,
      publicSnapshot: () => held.snapshot,
      rememberCatalogue: vi.fn(),
      parental: { viewScope: () => held.policy(), available: () => held.available() },
    }),
  };
});
vi.mock("../platform/desktop", () => ({ requestAede: held.request }));
vi.mock("../components/PageLoader", () => ({ PageLoader: () => undefined }));
vi.mock("../components/Feedback", () => ({ Feedback: () => undefined }));
vi.mock("../components/RecordingCover", () => ({
  RecordingCover: (props: Parameters<typeof RecordingCover>[0]) => {
    held.cover = props;
    return "recording-cover";
  },
}));
vi.mock("../components/MusicEntityView", () => ({
  MusicEntityView: (props: Parameters<typeof MusicEntityView>[0]) => {
    held.view = props;
  },
}));

it("recovers an emptied page and reads fresh participations when visibility changes", async () => {
  const reference = "artist:@phemios/local/member";
  const [policy, setPolicy] = createSignal("before");
  const [available, setAvailable] = createSignal(true);
  held.policy = policy;
  held.available = available;
  let total = 51;
  let finish: (() => void) | undefined;
  held.request.mockImplementation(async (path: string, query: Record<string, string>) => {
    if (path === "/api/v1/status") return { capabilities: ["member_participations"] };
    const offset = Number(query.offset);
    const result = {
      reference: query.ref,
      title: "Member",
      mbid: null,
      groups: [],
      participations: {
        offset,
        limit: 50,
        total,
        items: Array.from({ length: Math.min(50, Math.max(0, total - offset)) }, (_, i) => ({
          kind: "track",
          reference: `track:@phemios/local/${offset + i}`,
          title: `Track ${offset + i}`,
          detail: "Album",
        })),
      },
    };
    if (offset === 50 && result.participations.total === 51)
      await new Promise<void>((resolve) => (finish = resolve));
    return result;
  });
  const dispose = createRoot((dispose) => {
    MusicEntityPage({ kind: "participations", reference });
    return dispose;
  });
  try {
    const page = () => held.view?.entity.participations;
    await vi.waitFor(() => expect(page()?.total).toBe(51));
    total = 49;
    held.view?.onOffset?.(50);
    await vi.waitFor(() => {
      expect(page()?.total).toBe(49);
      expect(page()?.offset).toBe(0);
    });

    total = 51;
    held.view?.onOffset?.(50);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    total = 1;
    setPolicy("after");
    await vi.waitFor(() => expect(page()?.total).toBe(1));
    finish?.();
    await Promise.resolve();
    await Promise.resolve();
    expect(page()?.total).toBe(1);
    expect(page()?.offset).toBe(0);

    const requests = held.request.mock.calls.length;
    setAvailable(false);
    setPolicy("unverified");
    await Promise.resolve();
    expect(held.request).toHaveBeenCalledTimes(requests);

    total = 2;
    setAvailable(true);
    setPolicy("verified");
    await vi.waitFor(() => expect(page()?.total).toBe(2));
  } finally {
    finish?.();
    dispose();
  }
});

it.each([true, false])(
  "loads recording media with explicit track %s and refuses another recording",
  async (explicit) => {
    const reference = "recording:@phemios/local/session";
    const first = "track:@phemios/local/first",
      second = "track:@phemios/local/second";
    const album = { reference: "release:@phemios/local/second-edition", title: "Second edition" };
    held.albums = [];
    held.snapshot = {
      artists: [],
      albums: [],
      server: "https://music.example",
      accountId: "tester",
      scannedAt: 12,
      catalogueOnDemand: { artists: 3, albums: 3, labels: 0, tracks: 4, revision: "15" },
    };
    const selected = explicit ? second : first;
    const [track, setTrack] = createSignal<string | undefined>(explicit ? selected : undefined);
    held.policy = () => "";
    held.available = () => true;
    held.request.mockImplementation(async (path: string, query: Record<string, string>) => {
      if (path === "/api/v1/music")
        return {
          reference,
          title: "Session",
          mbid: null,
          groups: [
            {
              kind: "tracks",
              total: 2,
              items: [first, second].map((reference) => ({
                reference,
                title: "Session",
                detail: "Album",
              })),
            },
          ],
        };
      if (path === "/api/v1/presentation/albums") {
        expect(query.ref).toBe(album.reference);
        return {
          scanned_at: 12,
          catalog_revision: "15",
          total: 1,
          offset: 0,
          limit: 1,
          items: [{ ...album, year: null, artist: null, tags: [], track_count: 1 }],
        };
      }
      return {
        reference: query.ref,
        title: "Session",
        release: album.reference,
        recording: query.ref === selected ? reference : "recording:@phemios/local/other",
        duration_ms: null,
        disc_no: null,
        track_no: null,
        size: 0,
        spectrum_available: false,
        analyses: [],
        tags: {},
        properties: {
          codec: "flac",
          container: "FLAC",
          sample_rate: null,
          bit_depth: null,
          channels: null,
          bitrate_kbps: null,
          lossless: true,
        },
        credits: [
          {
            name: "Camille",
            reference: "artist:@phemios/local/camille",
            role: "main",
            source: "tags",
          },
        ],
        external_credits: [],
        credit_status: "waiting",
      };
    });
    const dispose = createRoot((dispose) => {
      MusicEntityPage({
        kind: "recording",
        reference,
        get trackReference() {
          return track();
        },
      });
      return dispose;
    });
    try {
      await vi.waitFor(() => expect(held.view?.recordingCredits?.credits[0]?.name).toBe("Camille"));
      expect(held.view?.recordingCredits?.reference).toBe(selected);
      await vi.waitFor(() => expect(held.view?.recordingAlbum).toMatchObject(album));
      expect(held.view?.recordingCover).toBe("recording-cover");
      expect(held.cover?.track.reference).toBe(selected);
      expect(held.cover?.album?.reference).toBe(album.reference);
      setTrack(selected === first ? second : first);
      await vi.waitFor(() => {
        expect(held.view?.recordingCredits).toBeUndefined();
        expect(held.view?.recordingAlbum).toBeUndefined();
        expect(held.view?.recordingCover).toBeUndefined();
        expect(held.view?.recordingCreditError).toBeTruthy();
      });
    } finally {
      dispose();
    }
  },
);

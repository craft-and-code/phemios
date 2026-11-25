import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createPresentation, type PresentationApi } from "./controller";
const tv = { name: "Salon", endpoint: "192.168.1.20:8009" };
function fixture() {
  const api: PresentationApi = {
    devices: vi.fn(async () => ({ items: [tv] })),
    inspect: vi.fn(async () => "a".repeat(64)),
    start: vi.fn(async (_airplay, _device, reply) => {
      reply({ ready: true });
      return 1;
    }),
    connect: vi.fn(async () => {}),
    status: vi.fn(async () => ({ status: "playing" })),
    stop: vi.fn(async () => {}),
  };
  return api;
}
afterEach(() => vi.useRealTimers());
it("discovers from the Mac, pins the explicitly confirmed TV, then shares without changing local playback", async () => {
  vi.useFakeTimers();
  await createRoot(async (dispose) => {
    const api = fixture(),
      present = vi.fn(),
      share = createPresentation(api, () => "owner");
    await share.discover();
    expect(share.devices()).toEqual([tv]);
    await share.select(tv);
    await share.begin("chromecast", present);
    expect(api.start).not.toHaveBeenCalled();
    share.setTrusted(true);
    await share.begin("chromecast", present);
    expect(present).toHaveBeenCalledOnce();
    expect(api.start).toHaveBeenCalledWith(
      false,
      tv.endpoint,
      expect.any(Function),
      "video",
      undefined,
    );
    expect(api.connect).toHaveBeenCalledWith(1, tv.endpoint, "a".repeat(64), false, undefined);
    expect(share.status()).toBe("connecting");
    await vi.advanceTimersByTimeAsync(1000);
    expect(share.status()).toBe("playing");
    await share.stop();
    expect(api.stop).toHaveBeenCalledWith(1);
    expect(share.active()).toBe(false);
    dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
it("AirPlay opens the native picker on the same prepared stream and can reopen it", async () => {
  await createRoot(async (dispose) => {
    const api = fixture(),
      share = createPresentation(api, () => "owner");
    const anchor = { x: 0.9, y: 0.8 };
    await share.begin("airplay", () => {}, false, anchor);
    expect(api.connect).toHaveBeenCalledWith(1, undefined, undefined, false, anchor);
    expect(api.devices).not.toHaveBeenCalled();
    expect(api.inspect).not.toHaveBeenCalled();
    expect(api.start).toHaveBeenCalledWith(
      true,
      undefined,
      expect.any(Function),
      "video",
      undefined,
    );
    await share.chooseAirplay();
    expect(api.start).toHaveBeenCalledOnce();
    expect(api.connect).toHaveBeenLastCalledWith(1, undefined, undefined, false, anchor);
    dispose();
    expect(api.stop).toHaveBeenCalledWith(1);
  });
});
it.each(["stop", "owner", "dispose"])("retires a late native start after %s", async (action) => {
  let finish!: (id: number) => void;
  await createRoot(async (dispose) => {
    const api = fixture();
    vi.mocked(api.start).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const [owner, setOwner] = createSignal("A"),
      share = createPresentation(api, owner);
    const pending = share.begin("airplay", () => {});
    await Promise.resolve();
    if (action === "stop") await share.stop();
    else if (action === "owner") {
      setOwner("B");
      await Promise.resolve();
    } else dispose();
    finish(7);
    await pending;
    expect(api.stop).toHaveBeenCalledWith(7);
    expect(api.connect).not.toHaveBeenCalled();
    if (action !== "dispose") dispose();
  });
});
it("cancels during native preparation and never connects a delayed ready callback", async () => {
  await createRoot(async (dispose) => {
    const api = fixture();
    let ready!: Parameters<PresentationApi["start"]>[2];
    vi.mocked(api.start).mockImplementation(async (_kind, _device, reply) => {
      ready = reply;
      return 3;
    });
    const share = createPresentation(api, () => "owner"),
      pending = share.begin("airplay", () => {});
    await Promise.resolve();
    await share.stop();
    ready({ ready: true });
    await pending;
    expect(api.stop).toHaveBeenCalledWith(3);
    expect(api.connect).not.toHaveBeenCalled();
    dispose();
  });
});
it("shows a capture refusal, closes its server and keeps it from becoming a receiver session", async () => {
  await createRoot(async (dispose) => {
    const api = fixture();
    vi.mocked(api.start).mockImplementation(async (_a, _d, reply) => {
      reply({ error: "Permission refused" });
      return 5;
    });
    const share = createPresentation(api, () => "owner");
    await share.begin("airplay", () => {});
    expect(share.error()).toBe("Permission refused");
    expect(share.status()).toBe("error");
    expect(api.stop).toHaveBeenCalledWith(5);
    expect(api.connect).not.toHaveBeenCalled();
    dispose();
  });
});
it("keeps a remote Stop failure visible", async () => {
  await createRoot(async (dispose) => {
    const api = fixture(),
      share = createPresentation(api, () => "owner");
    await share.begin("airplay", () => {});
    vi.mocked(api.stop).mockRejectedValueOnce(Error("Stop not confirmed"));
    await share.stop();
    expect(share.status()).toBe("error");
    expect(share.error()).toContain("Stop not confirmed");
    dispose();
  });
});
it("rejects malformed discoveries and a changed certificate until explicit reconfirmation", async () => {
  await createRoot(async (dispose) => {
    const api = fixture(),
      share = createPresentation(api, () => "owner");
    vi.mocked(api.devices).mockResolvedValueOnce({ items: [tv, tv] });
    await share.discover();
    expect(share.status()).toBe("error");
    await share.discover();
    await share.select(tv);
    share.setTrusted(true);
    vi.mocked(api.inspect).mockResolvedValueOnce("b".repeat(64));
    await share.select(tv);
    expect(share.trusted()).toBe(false);
    expect(share.pin()).toBe("b".repeat(64));
    dispose();
  });
});
it("a late AirPlay picker failure cannot retire a replacement share", async () => {
  await createRoot(async (dispose) => {
    const api = fixture();
    let next = 0,
      reject!: (failure: Error) => void;
    vi.mocked(api.start).mockImplementation(async (_kind, _device, reply) => {
      reply({ ready: true });
      return ++next;
    });
    const share = createPresentation(api, () => "owner");
    await share.begin("airplay", () => {});
    vi.mocked(api.connect).mockImplementationOnce(
      () =>
        new Promise((_yes, no) => {
          reject = no;
        }),
    );
    const pending = share.chooseAirplay();
    await share.stop();
    await share.begin("airplay", () => {});
    reject(Error("Old picker closed"));
    await pending;
    expect(share.error()).toBe("");
    expect(share.status()).toBe("connecting");
    expect(api.stop).not.toHaveBeenCalledWith(2);
    dispose();
  });
});
it.each(["Cast live Stop was not confirmed.", Error("Cast live Stop was not confirmed.")])(
  "shows one copy when capture retirement returns the same failure: %s",
  async (stop) => {
    await createRoot(async (dispose) => {
      const api = fixture(),
        share = createPresentation(api, () => "owner");
      vi.mocked(api.connect).mockRejectedValueOnce(Error("Cast live Stop was not confirmed."));
      vi.mocked(api.stop).mockRejectedValueOnce(stop);
      await share.begin("airplay", () => {});
      expect(share.status()).toBe("error");
      expect(share.error()).toBe("Cast live Stop was not confirmed.");
      expect(api.stop).toHaveBeenCalledWith(1);
      dispose();
    });
  },
);
it("preserves a distinct retirement failure alongside the connection failure", async () => {
  await createRoot(async (dispose) => {
    const api = fixture(),
      share = createPresentation(api, () => "owner");
    vi.mocked(api.connect).mockRejectedValueOnce(Error("Cast load was rejected."));
    vi.mocked(api.stop).mockRejectedValueOnce(Error("Cast live Stop was not confirmed."));
    await share.begin("airplay", () => {});
    expect(share.status()).toBe("error");
    expect(share.error()).toBe("Cast load was rejected. · Cast live Stop was not confirmed.");
    dispose();
  });
});
it("does not repeat a Stop cause already prefixed to delivery diagnostics", async () => {
  await createRoot(async (dispose) => {
    const api = fixture(),
      share = createPresentation(api, () => "owner");
    const cause = "Cast live Stop was not confirmed.",
      diagnostic = `${cause} · The TV did not fetch the presentation.`;
    vi.mocked(api.connect).mockRejectedValueOnce(Error(diagnostic));
    vi.mocked(api.stop).mockRejectedValueOnce(cause);
    await share.begin("airplay", () => {});
    expect(share.status()).toBe("error");
    expect(share.error()).toBe(diagnostic);
    dispose();
  });
});

it("audio-only AirPlay never opens Playback and passes the chosen content to native", async () => {
  await createRoot(async (dispose) => {
    const api = fixture(),
      present = vi.fn(),
      share = createPresentation(api, () => "owner");
    await share.begin("airplay", present, false, undefined, "audio");
    expect(present).not.toHaveBeenCalled();
    expect(api.start).toHaveBeenCalledWith(
      true,
      undefined,
      expect.any(Function),
      "audio",
      undefined,
    );
    expect(share.content()).toBe("audio");
    dispose();
  });
});
it("waits for the isolated Playback layout before starting video capture", async () => {
  await createRoot(async (dispose) => {
    let prepared!: () => void;
    const api = fixture(),
      share = createPresentation(api, () => "owner");
    const pending = share.begin(
      "airplay",
      () =>
        new Promise<void>((resolve) => {
          prepared = resolve;
        }),
      false,
      undefined,
      "video",
    );
    expect(api.start).not.toHaveBeenCalled();
    prepared();
    await pending;
    expect(api.start).toHaveBeenCalledWith(
      true,
      undefined,
      expect.any(Function),
      "video",
      undefined,
    );
    dispose();
  });
});
it("a cancelled layout preparation never starts capture", async () => {
  await createRoot(async (dispose) => {
    let prepared!: () => void;
    const api = fixture(),
      share = createPresentation(api, () => "owner");
    const pending = share.begin(
      "airplay",
      () =>
        new Promise<void>((resolve) => {
          prepared = resolve;
        }),
    );
    await share.stop();
    prepared();
    await pending;
    expect(api.start).not.toHaveBeenCalled();
    dispose();
  });
});

it("uses a dedicated view for Cast without navigating the Mac and closes it with the owned share", async () => {
  await createRoot(async (dispose) => {
    const api = fixture(),
      view = { open: vi.fn(async () => {}), close: vi.fn() },
      present = vi.fn();
    const share = createPresentation(api, () => "owner", view);
    await share.discover();
    await share.select(tv);
    share.setTrusted(true);
    await share.begin("chromecast", present);
    expect(view.open).toHaveBeenCalledOnce();
    expect(present).not.toHaveBeenCalled();
    expect(api.start).toHaveBeenCalledWith(
      false,
      tv.endpoint,
      expect.any(Function),
      "video",
      undefined,
    );
    await share.stop();
    expect(view.close).toHaveBeenCalledOnce();
    dispose();
  });
});
it("audio-only AirPlay does not open a TV document", async () => {
  await createRoot(async (dispose) => {
    const view = { open: vi.fn(async () => {}), close: vi.fn() },
      share = createPresentation(fixture(), () => "owner", view);
    await share.begin("airplay", () => {}, false, undefined, "audio");
    expect(view.open).not.toHaveBeenCalled();
    dispose();
  });
});

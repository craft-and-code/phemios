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
    let retirement: Promise<void> | undefined;
    if (action === "stop") retirement = share.stop();
    else if (action === "owner") {
      setOwner("B");
      await Promise.resolve();
    } else dispose();
    finish(7);
    await pending;
    await retirement;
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

function pairedFixture(paired = false) {
  const api = fixture();
  const receiver = { ...tv, identity: "salon._airplay._tcp.local" };
  api.devices = vi.fn(async () => ({ items: [receiver] }));
  api.airplay = {
    prepare: vi.fn(async () => ({ ticket: "a".repeat(32), paired })),
    pair: vi.fn(async () => ({ ticket: "a".repeat(32), paired: true })),
    cancel: vi.fn(async () => {}),
    forget: vi.fn(async () => {}),
  };
  return { api, receiver };
}
it.each(["audio", "video"] as const)(
  "reverifies a known %s AirPlay endpoint after Stop without scanning the network",
  async (content) => {
    await createRoot(async (dispose) => {
      try {
        const { api, receiver } = pairedFixture(true);
        const share = createPresentation(api, () => "owner");
        await share.discover("airplay");
        await share.select(receiver);
        await share.begin("airplay", () => {}, false, undefined, content);
        await share.stopAndRetainReceiver();
        expect(api.devices).toHaveBeenCalledOnce();
        expect(api.airplay!.prepare).toHaveBeenCalledTimes(2);
        expect(api.airplay!.pair).not.toHaveBeenCalled();
        expect(share.selected()).toEqual(receiver);
        expect(share.paired()).toBe(true);
        expect(api.start).toHaveBeenCalledOnce();
        await share.begin("airplay", () => {}, false, undefined, content);
        expect(api.start).toHaveBeenCalledTimes(2);
      } finally {
        dispose();
      }
    });
  },
);
it.each(["audio", "video"] as const)(
  "can restart %s AirPlay after Stop with a freshly verified grant and no manual discovery",
  async (content) => {
    await createRoot(async (dispose) => {
      try {
        const { api, receiver } = pairedFixture(true);
        const share = createPresentation(api, () => "owner");
        const renewed = { ...receiver, endpoint: "192.168.1.21:7000" };
        vi.mocked(api.devices)
          .mockResolvedValueOnce({ items: [receiver] })
          .mockResolvedValueOnce({ items: [renewed] });
        vi.mocked(api.airplay!.prepare)
          .mockResolvedValueOnce({ ticket: "a".repeat(32), paired: true })
          .mockRejectedValueOnce(Error("Receiver moved from its previous endpoint"))
          .mockResolvedValueOnce({ ticket: "b".repeat(32), paired: true });
        await share.discover("airplay");
        await share.select(receiver);
        await share.begin("airplay", () => {}, false, undefined, content);
        await share.stopAndRetainReceiver();
        expect(api.stop).toHaveBeenCalledOnce();
        expect(api.airplay!.cancel).toHaveBeenCalledWith("a".repeat(32));
        expect(share.selected()).toEqual(renewed);
        expect(share.paired()).toBe(true);
        expect(share.busy()).toBe(false);
        expect(api.devices).toHaveBeenCalledTimes(2);
        expect(api.airplay!.prepare).toHaveBeenNthCalledWith(3, renewed.identity, renewed.endpoint);
        expect(api.airplay!.pair).not.toHaveBeenCalled();
        expect(api.start).toHaveBeenCalledOnce();
        await share.begin("airplay", () => {}, false, undefined, content);
        expect(api.start).toHaveBeenCalledTimes(2);
        expect(api.connect).toHaveBeenCalledTimes(2);
        expect(api.connect).toHaveBeenLastCalledWith(
          1,
          renewed.endpoint,
          undefined,
          false,
          undefined,
        );
        expect(share.error()).toBe("");
      } finally {
        dispose();
      }
    });
  },
);
it.each(["owner", "stop", "dispose"])(
  "does not restore an AirPlay receiver from a delayed rediscovery after %s",
  async (action) => {
    await createRoot(async (dispose) => {
      let finish!: (value: { items: (typeof receiver)[] }) => void;
      const { api, receiver } = pairedFixture(true);
      const [owner, setOwner] = createSignal("first");
      const share = createPresentation(api, owner);
      try {
        await share.discover("airplay");
        await share.select(receiver);
        await share.begin("airplay", () => {}, false, undefined, "audio");
        vi.mocked(api.airplay!.prepare).mockRejectedValueOnce(
          Error("Previous endpoint unavailable"),
        );
        vi.mocked(api.devices).mockImplementationOnce(
          () =>
            new Promise((resolve) => {
              finish = resolve;
            }),
        );
        const stopping = share.stopAndRetainReceiver();
        await vi.waitFor(() => expect(api.devices).toHaveBeenCalledTimes(2));
        if (action === "owner") {
          setOwner("second");
          await Promise.resolve();
        } else if (action === "stop") await share.stop();
        else dispose();
        finish({ items: [receiver] });
        await stopping;
        expect(api.airplay!.prepare).toHaveBeenCalledTimes(2);
        expect(api.start).toHaveBeenCalledOnce();
        expect(share.paired()).toBe(false);
        expect(share.selected()).toBeUndefined();
      } finally {
        dispose();
      }
    });
  },
);
it("does not select a different television when the stopped AirPlay receiver disappears", async () => {
  await createRoot(async (dispose) => {
    try {
      const { api, receiver } = pairedFixture(true);
      const share = createPresentation(api, () => "owner");
      await share.discover("airplay");
      await share.select(receiver);
      await share.begin("airplay", () => {}, false, undefined, "audio");
      vi.mocked(api.airplay!.prepare).mockRejectedValueOnce(Error("Previous endpoint unavailable"));
      vi.mocked(api.devices).mockResolvedValueOnce({
        items: [{ ...receiver, identity: "other._airplay._tcp.local" }],
      });
      await share.stopAndRetainReceiver();
      expect(share.selected()).toBeUndefined();
      expect(share.paired()).toBe(false);
      expect(api.airplay!.prepare).toHaveBeenCalledTimes(2);
      expect(api.start).toHaveBeenCalledOnce();
    } finally {
      dispose();
    }
  });
});
it("an account cleanup Stop does not rediscover or verify the previous AirPlay receiver", async () => {
  await createRoot(async (dispose) => {
    try {
      const { api, receiver } = pairedFixture(true);
      const share = createPresentation(api, () => "owner");
      await share.discover("airplay");
      await share.select(receiver);
      await share.begin("airplay", () => {}, false, undefined, "audio");
      await share.stop();
      expect(share.paired()).toBe(false);
      expect(api.devices).toHaveBeenCalledOnce();
      expect(api.airplay!.prepare).toHaveBeenCalledOnce();
    } finally {
      dispose();
    }
  });
});
it.each(["stop", "discovery", "verification"])(
  "keeps an explicit error and no ready grant when AirPlay retry renewal fails during %s",
  async (step) => {
    await createRoot(async (dispose) => {
      try {
        const { api, receiver } = pairedFixture(true);
        const share = createPresentation(api, () => "owner");
        await share.discover("airplay");
        await share.select(receiver);
        await share.begin("airplay", () => {}, false, undefined, "audio");
        const failure = Error(`Refused ${step}`);
        if (step === "stop") vi.mocked(api.stop).mockRejectedValueOnce(failure);
        if (step === "discovery") {
          vi.mocked(api.airplay!.prepare).mockRejectedValueOnce(failure);
          vi.mocked(api.devices).mockRejectedValueOnce(failure);
        }
        if (step === "verification")
          vi.mocked(api.airplay!.prepare)
            .mockRejectedValueOnce(failure)
            .mockRejectedValueOnce(failure);
        await share.stopAndRetainReceiver();
        expect(share.status()).toBe("error");
        expect(share.error()).toContain(failure.message);
        expect(share.paired()).toBe(false);
        expect(api.start).toHaveBeenCalledOnce();
        if (step === "stop") expect(api.devices).toHaveBeenCalledOnce();
      } finally {
        dispose();
      }
    });
  },
);
it("pairs the selected AirPlay receiver inside the app before sending the unchanged prepared stream", async () => {
  await createRoot(async (dispose) => {
    const { api, receiver } = pairedFixture();
    const share = createPresentation(api, () => "owner");
    await share.discover("airplay");
    expect(api.devices).toHaveBeenCalledWith("airplay");
    await share.select(receiver);
    expect(api.inspect).not.toHaveBeenCalled();
    expect(share.pairingRequired()).toBe(true);
    await share.begin("airplay", () => {});
    expect(api.start).not.toHaveBeenCalled();
    await share.pair("1234");
    expect(api.airplay!.pair).toHaveBeenCalledWith("a".repeat(32), "1234");
    expect(share.paired()).toBe(true);
    await share.begin("airplay", () => {}, false, { x: 1, y: 1 }, "audio");
    expect(api.start).toHaveBeenCalledWith(
      true,
      receiver.endpoint,
      expect.any(Function),
      "audio",
      undefined,
    );
    expect(api.connect).toHaveBeenCalledWith(1, receiver.endpoint, undefined, false, undefined);
    await share.chooseAirplay();
    expect(api.stop).toHaveBeenCalledWith(1);
    expect(api.devices).toHaveBeenLastCalledWith("airplay");
    expect(api.connect).toHaveBeenCalledOnce();
    dispose();
  });
});
it.each(["stop", "owner", "dispose"])(
  "retires a delayed AirPlay association after %s",
  async (action) => {
    await createRoot(async (dispose) => {
      const { api, receiver } = pairedFixture(true);
      let finish!: (reply: { ticket: string; paired: boolean }) => void;
      vi.mocked(api.airplay!.prepare).mockImplementation(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      );
      const [owner, setOwner] = createSignal("A");
      const share = createPresentation(api, owner);
      await share.discover("airplay");
      const pending = share.select(receiver);
      await Promise.resolve();
      if (action === "stop") await share.stop();
      else if (action === "owner") {
        setOwner("B");
        await Promise.resolve();
      } else dispose();
      finish({ ticket: "a".repeat(32), paired: true });
      await pending;
      expect(share.paired()).toBe(false);
      expect(api.airplay!.cancel).toHaveBeenCalledWith("a".repeat(32));
      expect(api.start).not.toHaveBeenCalled();
      if (action !== "dispose") dispose();
    });
  },
);
it("does not reuse an AirPlay grant after a rejected PIN or forget", async () => {
  await createRoot(async (dispose) => {
    const { api, receiver } = pairedFixture();
    const share = createPresentation(api, () => "owner");
    await share.discover("airplay");
    await share.select(receiver);
    vi.mocked(api.airplay!.pair).mockRejectedValueOnce(Error("PIN incorrect"));
    await share.pair("0000");
    expect(share.error()).toContain("PIN incorrect");
    expect(share.pairingRequired()).toBe(false);
    await share.begin("airplay", () => {});
    expect(api.start).not.toHaveBeenCalled();
    vi.mocked(api.airplay!.prepare).mockResolvedValue({ ticket: "a".repeat(32), paired: true });
    await share.select(receiver);
    await share.forgetAirplay();
    expect(api.airplay!.forget).toHaveBeenCalledWith("a".repeat(32));
    expect(share.paired()).toBe(false);
    dispose();
  });
});
it("keeps a revoked saved pairing blocked until it is explicitly forgotten", async () => {
  await createRoot(async (dispose) => {
    const { api, receiver } = pairedFixture();
    vi.mocked(api.airplay!.prepare).mockResolvedValue({
      ticket: "a".repeat(32),
      paired: false,
      repair: "Receiver signature changed",
    });
    const share = createPresentation(api, () => "owner");
    await share.discover("airplay");
    await share.select(receiver);
    expect(share.paired()).toBe(false);
    expect(share.pairingRequired()).toBe(false);
    expect(share.canForgetAirplay()).toBe(true);
    expect(share.error()).toBe("Receiver signature changed");
    await share.pair("1234");
    await share.begin("airplay", () => {});
    expect(api.airplay!.pair).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
    await share.forgetAirplay();
    expect(api.airplay!.forget).toHaveBeenCalledOnce();
    expect(share.error()).toBe("");
    dispose();
  });
});
it("retires an in-flight PIN result after an account change", async () => {
  await createRoot(async (dispose) => {
    const { api, receiver } = pairedFixture();
    let finish!: (reply: { ticket: string; paired: boolean }) => void;
    vi.mocked(api.airplay!.pair).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const [owner, setOwner] = createSignal("A");
    const share = createPresentation(api, owner);
    await share.discover("airplay");
    await share.select(receiver);
    const pairing = share.pair("1234");
    setOwner("B");
    await Promise.resolve();
    finish({ ticket: "a".repeat(32), paired: true });
    await pairing;
    expect(share.paired()).toBe(false);
    expect(api.airplay!.cancel).toHaveBeenCalledWith("a".repeat(32));
    dispose();
  });
});

it("does not repeat a shorter native cause already included before the prepared format", async () => {
  vi.useFakeTimers();
  await createRoot(async (dispose) => {
    const api = fixture();
    const share = createPresentation(api, () => "owner");
    const cause = "AirPlay : receiver refused (status 500) · Prêt : false.\nHTTP GET : index 0/0.";
    const diagnostic = `${cause}\nFormat préparé : ALAC, 44100 Hz, 32 bits, 2 canaux.`;
    vi.mocked(api.status).mockResolvedValueOnce({ status: "error", error: diagnostic });
    vi.mocked(api.stop).mockRejectedValueOnce(cause);
    await share.begin("airplay", () => {});
    await vi.advanceTimersByTimeAsync(1000);
    expect(share.error()).toBe(diagnostic);
    dispose();
  });
});
it("serializes receiver retirement before another Stop or a replacement share can close its view", async () => {
  await createRoot(async (dispose) => {
    const api = fixture(),
      view = { open: vi.fn(async () => {}), close: vi.fn(async () => {}) };
    let finish!: () => void;
    vi.mocked(api.connect).mockRejectedValueOnce(Error("Receiver refused playback"));
    vi.mocked(api.stop).mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const share = createPresentation(api, () => "owner", view);
    const first = share.begin("airplay", () => {});
    await vi.waitFor(() => expect(api.stop).toHaveBeenCalledOnce());
    try {
      expect(share.busy()).toBe(true);
      const secondStop = share.stop();
      await Promise.resolve();
      await Promise.resolve();
      expect(view.close).not.toHaveBeenCalled();
      await share.begin("airplay", () => {});
      expect(api.start).toHaveBeenCalledOnce();
      finish();
      await first;
      await secondStop;
      expect(view.close).toHaveBeenCalledOnce();
      expect(share.status()).toBe("idle");
      await share.begin("airplay", () => {});
      expect(api.start).toHaveBeenCalledTimes(2);
    } finally {
      finish();
      await first;
      dispose();
    }
  });
});
it("retiring an AirPlay selection before Cast discovery clears its association and restores Cast inspection", async () => {
  await createRoot(async (dispose) => {
    const { api, receiver } = pairedFixture(true);
    const share = createPresentation(api, () => "owner");
    vi.mocked(api.devices).mockImplementation(async (mode) => ({
      items: mode === "airplay" ? [receiver] : [tv],
    }));
    await share.discover("airplay");
    await share.select(receiver);
    expect(share.paired()).toBe(true);
    await share.discover("chromecast");
    expect(api.airplay!.cancel).toHaveBeenCalledWith("a".repeat(32));
    expect(share.paired()).toBe(false);
    expect(share.selected()).toBeUndefined();
    await share.select(tv);
    expect(api.inspect).toHaveBeenCalledWith(tv.endpoint);
    share.setTrusted(true);
    expect(share.pin()).not.toBe("");
    await share.discover("airplay");
    expect(share.trusted()).toBe(false);
    expect(share.pin()).toBe("");
    dispose();
  });
});

it.each(["pair", "connect", "stop"] as const)(
  "can reselect and verify the same AirPlay receiver after a failed %s",
  async (step) => {
    await createRoot(async (dispose) => {
      const { api, receiver } = pairedFixture(step !== "pair");
      const share = createPresentation(api, () => "owner");
      const message = `Receiver ${step} refused`;
      const failure = Error(message);
      if (step === "pair") vi.mocked(api.airplay!.pair).mockRejectedValueOnce(failure);
      if (step === "connect") vi.mocked(api.connect).mockRejectedValueOnce(failure);
      if (step === "stop") vi.mocked(api.stop).mockRejectedValueOnce(failure);
      try {
        await share.discover("airplay");
        await share.select(receiver);
        if (step === "pair") await share.pair("1234");
        else {
          await share.begin("airplay", () => {}, false, undefined, "audio");
          if (step === "stop") await share.stop();
        }
        expect(share.status()).toBe("error");
        expect(share.error()).toContain(message);
        expect(share.paired()).toBe(false);
        expect(api.airplay!.cancel).toHaveBeenCalledWith("a".repeat(32));
        // Re-selecting the current dropdown option must perform a fresh verification,
        // rather than reuse the grant that the failed attempt already retired.
        await share.select(receiver);
        expect(api.airplay!.prepare).toHaveBeenCalledTimes(2);
        if (step === "pair") {
          expect(share.pairingRequired()).toBe(true);
          await share.pair("5678");
        }
        expect(share.paired()).toBe(true);
        await share.begin("airplay", () => {}, false, undefined, "audio");
        expect(share.status()).toBe("connecting");
        expect(share.error()).toBe("");
        expect(api.connect).toHaveBeenLastCalledWith(
          1,
          receiver.endpoint,
          undefined,
          false,
          undefined,
        );
        await share.stop();
      } finally {
        dispose();
      }
    });
  },
);

it.each(["airplay", "chromecast"] as const)(
  "does not offer devices from the previous protocol when %s discovery fails",
  async (mode) => {
    await createRoot(async (dispose) => {
      const { api, receiver } = pairedFixture(true);
      vi.mocked(api.devices).mockImplementation(async (kind) => ({
        items: kind === "airplay" ? [receiver] : [tv],
      }));
      const share = createPresentation(api, () => "owner");
      try {
        await share.discover(mode === "airplay" ? "chromecast" : "airplay");
        await share.select(share.devices()[0]!);
        vi.mocked(api.devices).mockRejectedValueOnce(Error("Discovery failed"));
        await share.discover(mode);
        expect(share.status()).toBe("error");
        expect(share.error()).toBe("Discovery failed");
        expect(share.selected()).toBeUndefined();
        expect(share.devices()).toEqual([]);
        await share.discover(mode);
        expect(share.error()).toBe("");
        expect(share.devices()).toEqual(mode === "airplay" ? [receiver] : [tv]);
      } finally {
        dispose();
      }
    });
  },
);

it("waits for a cancelled native start to be retired before accepting another share", async () => {
  await createRoot(async (dispose) => {
    const api = fixture();
    const view = { open: vi.fn(async () => {}), close: vi.fn(async () => {}) };
    let finish!: (id: number) => void;
    vi.mocked(api.start).mockImplementationOnce(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve;
        }),
    );
    const share = createPresentation(api, () => "owner", view);
    const first = share.begin("airplay", () => {});
    await vi.waitFor(() => expect(api.start).toHaveBeenCalledOnce());
    let stopped = false;
    const stopping = share.stop().then(() => {
      stopped = true;
    });
    try {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
      expect(stopped).toBe(false);
      expect(share.busy()).toBe(true);
      expect(view.close).not.toHaveBeenCalled();
      await share.begin("airplay", () => {});
      expect(api.start).toHaveBeenCalledOnce();
      finish(7);
      await Promise.all([first, stopping]);
      expect(api.stop).toHaveBeenCalledTimes(1);
      expect(api.stop).toHaveBeenCalledWith(7);
      expect(view.close).toHaveBeenCalledOnce();
      expect(share.status()).toBe("idle");
      await share.begin("airplay", () => {});
      expect(api.start).toHaveBeenCalledTimes(2);
      await share.stop();
    } finally {
      finish(7);
      await Promise.allSettled([first, stopping]);
      dispose();
    }
  });
});

it.each(["stop", "owner", "dispose"])(
  "settles a native AirPlay start waiting for readiness after %s",
  async (action) => {
    await createRoot(async (dispose) => {
      const { api, receiver } = pairedFixture(true);
      let reply!: Parameters<PresentationApi["start"]>[2];
      vi.mocked(api.start).mockImplementationOnce(async (_airplay, _device, callback) => {
        reply = callback;
        return 7;
      });
      const [owner, setOwner] = createSignal("first");
      const share = createPresentation(api, owner);
      await share.discover("airplay");
      await share.select(receiver);
      let settled = false;
      const pending = share
        .begin("airplay", () => {}, false, undefined, "audio")
        .then(() => {
          settled = true;
        });
      try {
        await vi.waitFor(() => expect(api.start).toHaveBeenCalledOnce());
        expect(share.status()).toBe("preparing");
        if (action === "stop") await share.stopAndRetainReceiver();
        else if (action === "owner") {
          setOwner("second");
          await Promise.resolve();
        } else dispose();
        await vi.waitFor(() => expect(settled).toBe(true), { timeout: 100 });
        expect(api.stop).toHaveBeenCalledExactlyOnceWith(7);
        expect(api.connect).not.toHaveBeenCalled();
        if (action === "stop") {
          await share.begin("airplay", () => {}, false, undefined, "audio");
          expect(api.connect).toHaveBeenCalledOnce();
          reply({ error: "Late readiness failure from the retired capture" });
          await Promise.resolve();
          expect(share.status()).toBe("connecting");
          expect(share.error()).toBe("");
          expect(api.stop).toHaveBeenCalledOnce();
        }
      } finally {
        dispose();
        reply({ ready: true });
        await pending;
      }
    });
  },
);
it("completes cancellation when the delayed native start refuses to create a capture", async () => {
  await createRoot(async (dispose) => {
    const api = fixture();
    let refuse!: (error: Error) => void;
    vi.mocked(api.start).mockImplementationOnce(
      () =>
        new Promise<number>((_resolve, reject) => {
          refuse = reject;
        }),
    );
    const share = createPresentation(api, () => "owner");
    const pending = share.begin("airplay", () => {});
    await Promise.resolve();
    const stopping = share.stop();
    refuse(Error("The cancelled native window is closed"));
    await Promise.all([pending, stopping]);
    expect(share.status()).toBe("idle");
    expect(share.error()).toBe("");
    expect(api.stop).not.toHaveBeenCalled();
    expect(api.connect).not.toHaveBeenCalled();
    await share.begin("airplay", () => {});
    expect(api.connect).toHaveBeenCalledOnce();
    await share.stop();
    dispose();
  });
});

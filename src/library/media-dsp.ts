import { createPcmGraph, pcmPacket, type PcmCapture, type PcmRelay } from "./media-pcm";
import { openMediaProxy, closeMediaProxy } from "../platform/desktop";
import { createEffect, createSignal, on, onCleanup } from "solid-js";
import {
  getRuntimeInfo,
  isNative,
  mediaDspRequest,
  type MediaDspAction,
  type MediaDspStatus,
} from "../platform/desktop";
import { createAudioSettingQueue } from "./audio-setting-queue";
import { primeMediaDecoder } from "./media-dsp-prime";
import type { AccountSession } from "./server";
import type { SourceId } from "./sources";
import { t } from "../i18n";

type Held = { owner: AccountSession; source: SourceId; epoch: number };
type Lease = Held & {
  revision: number;
  capture?: PcmCapture;
  frames?: Promise<void>;
  park?: () => Promise<void>;
};
function status(raw: unknown): MediaDspStatus {
  const value = raw as MediaDspStatus | null;
  if (
    !value ||
    typeof value !== "object" ||
    typeof value.ready !== "boolean" ||
    typeof value.suspended !== "boolean" ||
    typeof value.error !== "string" ||
    value.error.length > 4096 ||
    [value.revision, value.inputRate, value.outputRate, value.processedFrames].some(
      (n) => !Number.isSafeInteger(n) || n < 0,
    ) ||
    (value.ready &&
      (!value.revision ||
        value.inputRate < 8000 ||
        value.inputRate > 192000 ||
        value.outputRate < 8000 ||
        value.outputRate > 768000))
  )
    throw Error(t("État du DSP des médias invalide."));
  return value;
}
/** One retained, account-owned media route; cancellation never retires a successor's capture.
 * Keep admission, coalesced writes and polling together so teardown has one lease owner.
 */
export function createMediaDsp(options: {
  owner: () => AccountSession | undefined;
  source: () => SourceId;
  device: () => string;
  policy: () => string;
  volume: () => Promise<number>;
  profile: () => Promise<string>;
  revision: () => unknown;
  pause: () => Promise<void>;
  error: (message: string) => void;
  prime?: (signal: AbortSignal) => Promise<() => void>;
  call?: (source: SourceId, owner: AccountSession, action: MediaDspAction) => Promise<unknown>;
}) {
  const call = options.call ?? mediaDspRequest;
  const [processing, setProcessing] = createSignal(false);
  const [relay, setRelay] = createSignal<PcmRelay>();
  const [level, setLevel] = createSignal(0);
  let latestSamples: number[] = [];
  let graph: Awaited<ReturnType<typeof createPcmGraph>> | undefined;
  let wantedToken: string | undefined;
  let writingFrames = 0;
  let epoch = 0,
    disposed = false,
    lease: Lease | undefined,
    releasePrime: (() => void) | undefined;
  let lifetime = new AbortController();
  let pending: { epoch: number; promise: Promise<void> } | undefined;
  let checking: Lease | undefined, failing: Lease | undefined;
  const requirePcm = () => {
    if (!["dsp", "without-effects"].includes(options.policy()) || options.device().startsWith("@"))
      throw Error(
        t(
          "Cette source nécessite une sortie PCM ; le bit-perfect et le DoP restent réservés aux sources compatibles.",
        ),
      );
  };
  const fallback = {};
  const current = (held: Held) =>
    !disposed &&
    held.epoch === epoch &&
    held.owner === options.owner() &&
    held.source === options.source();
  async function release(held: Lease) {
    await call(held.source, held.owner, {
      kind: "stop",
      revision: held.revision,
      ...(held.capture ? { capture_token: held.capture.token } : {}),
    });
  }
  async function fail(held: Lease, error: unknown) {
    if (!current(held) || lease !== held || failing === held) return;
    failing = held;
    try {
      // Keep the native suppression lease if Pause cannot be acknowledged.
      await options.pause();
      if (!current(held) || lease !== held) return;
      options.error(String(error instanceof Error ? error.message : error));
      await release(held);
      if (lease === held) {
        lease = undefined;
        setProcessing(false);
        wantedToken = undefined;
        setRelay(undefined);
        graph?.setToken("");
      }
    } catch (error) {
      if (current(held)) options.error(String(error));
    } finally {
      if (failing === held) failing = undefined;
    }
  }
  const volume = createAudioSettingQueue(
    () => ({
      lifetime: epoch,
      profile: options.owner() ?? fallback,
      revision: lease?.revision ?? 0,
    }),
    async (value: number, admitted) => {
      const held = lease;
      if (!held || !current(held) || !admitted()) return;
      try {
        const reply = status(
          await call(held.source, held.owner, { kind: "volume", revision: held.revision, value }),
        );
        if (admitted() && reply.error) throw Error(reply.error);
      } catch (error) {
        if (admitted()) await fail(held, error);
      }
    },
  );
  const profile = createAudioSettingQueue(
    () => ({
      lifetime: epoch,
      profile: options.owner() ?? fallback,
      revision: lease?.revision ?? 0,
    }),
    async (_revision: number, admitted, pending) => {
      const held = lease;
      if (!held || !current(held)) return;
      try {
        requirePcm();
        const policy = options.policy();
        const document = await options.profile();
        if (!admitted() || pending()) return;
        requirePcm();
        const reply = status(
          await call(held.source, held.owner, {
            kind: "profile",
            revision: held.revision,
            profile: document,
            policy,
          }),
        );
        if (admitted() && !pending() && reply.error) throw Error(reply.error);
      } catch (error) {
        if (admitted() && !pending()) await fail(held, error);
      }
    },
  );
  let profileEpoch = 0;
  createEffect(() => {
    options.revision();
    options.policy();
    options.device();
    if (lease && current(lease)) void profile(++profileEpoch);
  });
  function submit(raw: unknown) {
    const held = lease;
    if (
      !held ||
      !current(held) ||
      !pcmPacket(raw) ||
      raw.token !== held.capture?.token ||
      raw.token !== wantedToken ||
      raw.route !== held.capture.route
    )
      return;
    if (writingFrames >= 8) {
      void fail(held, Error(t("La transmission audio est trop lente. Relancez le lecteur.")));
      return;
    }
    latestSamples = raw.samples;
    setLevel(
      Math.min(1, Math.sqrt(raw.samples.reduce((sum, v) => sum + v * v, 0) / raw.samples.length)),
    );
    writingFrames++;
    held.frames = (held.frames ?? Promise.resolve())
      .then(async () => {
        if (current(held) && lease === held && wantedToken === raw.token)
          await call(held.source, held.owner, { kind: "frames", packet: raw });
      })
      .catch((error) => {
        if (current(held) && lease === held && wantedToken === raw.token) void fail(held, error);
      })
      .finally(() => {
        writingFrames--;
      });
  }
  const retire = () => {
    epoch++;
    lifetime.abort();
    lifetime = new AbortController();
    const held = lease;
    lease = undefined;
    setProcessing(false);
    wantedToken = undefined;
    latestSamples = [];
    setLevel(0);
    setRelay(undefined);
    graph = undefined;
    const close = releasePrime;
    releasePrime = undefined;
    if (held) {
      const paused = options.pause();
      void paused
        .then(async () => {
          close?.();
          await release(held);
        })
        .catch(() => console.warn("Media DSP cleanup failed; suppression retained"));
    } else close?.();
  };
  createEffect(on([options.owner, options.source], retire));
  async function prepare(
    admitted = () => true,
    route: "main" | "embedded" = "main",
  ): Promise<void> {
    if (!isNative() || disposed || !admitted()) return;
    const owner = options.owner();
    if (!owner) throw Error(t("Connectez-vous pour démarrer ce média."));
    requirePcm();
    const held: Held = { owner, source: options.source(), epoch };
    const signal = lifetime.signal;
    const previous = pending?.epoch === epoch ? pending.promise : undefined;
    const promise = (async () => {
      // A previous refusal remains visible to its caller, without poisoning a later explicit retry.
      if (previous) await previous.catch(() => {});
      if (!current(held) || !admitted()) return;
      const runtime = await getRuntimeInfo();
      if (!current(held) || !admitted()) return;
      if (!runtime.capabilities?.includes("media_dsp_f64_v1"))
        throw Error(
          t(
            "Le DSP des médias nécessite une version native compatible de Phémios (macOS 14.2+, Windows ou Linux).",
          ),
        );
      let capture: PcmCapture | undefined;
      if (runtime.capabilities.includes("media_pcm_ingress_v1")) {
        const token = crypto.randomUUID().replaceAll("-", "");
        wantedToken = token;
        setRelay(undefined);
        if (!graph) {
          const created = await createPcmGraph(submit, () => {
            const held = lease;
            if (held && current(held))
              void fail(held, Error(t("La capture audio a été interrompue.")));
          });
          if (!current(held)) {
            await created.close();
            return;
          }
          graph = created;
          releasePrime = () => {
            void created.close().catch(() => console.warn("PCM graph cleanup failed"));
          };
        }
        graph.setToken("");
        capture = { token, route, rate: 48000, initial: await graph.prime(signal) };
      } else if (!releasePrime) {
        const close = await (options.prime ?? primeMediaDecoder)(signal);
        if (!current(held)) {
          close();
          return;
        }
        releasePrime = close;
      }
      if (!current(held) || !admitted()) return;
      const selected = { device: options.device(), policy: options.policy() };
      const document = await options.profile();
      if (!current(held) || !admitted()) return;
      if (selected.device !== options.device() || selected.policy !== options.policy())
        throw Error(t("La sortie audio a changé."));
      const reply = status(
        await call(held.source, owner, {
          kind: "prepare",
          device: selected.device,
          policy: selected.policy,
          profile: document,
          ...(capture ? { capture } : {}),
        }),
      );
      if (!current(held)) {
        if (reply.revision)
          await release({ ...held, revision: reply.revision, ...(capture ? { capture } : {}) });
        return;
      }
      if (!reply.ready || reply.error)
        throw Error(reply.error || t("Le DSP des médias n’est pas prêt."));
      const adopted: Lease = { ...held, revision: reply.revision, ...(capture ? { capture } : {}) };
      lease = adopted;
      if (capture) {
        const parks = new Set<() => Promise<void>>();
        adopted.park = async () => {
          await Promise.all([...parks].map((park) => park()));
        };
        graph?.setToken(capture.token);
        setRelay({
          token: capture.token,
          registerPark(park) {
            parks.add(park);
            return () => {
              parks.delete(park);
            };
          },
          submit,
          error: () => {
            void fail(adopted, Error(t("La capture audio du lecteur intégré a été interrompue.")));
          },
        });
      }
      setProcessing(true);
      if (selected.device !== options.device() || selected.policy !== options.policy())
        throw Error(t("La sortie audio a changé."));
      const level = await options.volume();
      if (!current(held)) return;
      await volume(level);
      await volume.settled();
      if (admitted() && !processing())
        throw Error(t("La sortie DSP des médias a été interrompue."));
    })();
    pending = { epoch, promise };
    await promise;
  }
  const timer = setInterval(() => {
    const held = lease;
    if (
      !held ||
      !current(held) ||
      checking === held ||
      failing === held ||
      (pending?.epoch === epoch && !processing())
    )
      return;
    checking = held;
    void (async () => {
      try {
        const value = status(
          await call(held.source, held.owner, { kind: "status", revision: held.revision }),
        );
        if (current(held) && value.error) await fail(held, value.error);
      } catch (error) {
        if (current(held)) await fail(held, error);
      } finally {
        if (checking === held) checking = undefined;
      }
    })();
  }, 500);
  onCleanup(() => {
    disposed = true;
    clearInterval(timer);
    retire();
  });
  return {
    processing,
    portable: () => !!lease?.capture,
    level,
    sample(target: Float32Array) {
      target.fill(0);
      if (!lease?.capture || !latestSamples.length) return false;
      for (let i = 0; i < target.length; i++)
        target[i] = Math.max(-1, Math.min(1, latestSamples[(i * 2) % latestSamples.length] ?? 0));
      return true;
    },
    relay,
    prepare,
    async park() {
      const held = lease;
      if (!held?.capture || !current(held)) return;
      await held.park?.();
      if (current(held) && lease === held) await graph?.park();
    },
    async captureElement(element: HTMLMediaElement) {
      const held = lease;
      if (!held?.capture || !graph) return () => {};
      if (!current(held)) throw Error(t("La sortie audio a changé."));
      try {
        return await graph.attach(element);
      } catch (error) {
        await fail(held, error);
        throw error;
      }
    },
    async proxy(address: string) {
      const held = lease;
      if (!held?.capture || !current(held)) return { url: address, release: () => {} };
      const url = await openMediaProxy(held.source, held.owner, address);
      const release = () => {
        void closeMediaProxy(url).catch(() => console.warn("Media relay cleanup failed"));
      };
      if (!current(held) || lease !== held) {
        release();
        throw Error(t("La sortie audio a changé."));
      }
      return { url, release };
    },
    volume(value: number) {
      if (!Number.isFinite(value) || value < 0 || value > 1)
        throw Error(t("Volume des médias invalide."));
      void volume(value).catch((error) => {
        const held = lease;
        if (held) void fail(held, error);
      });
    },
    async settled() {
      await volume.settled();
      if (isNative() && !processing())
        throw Error(t("La sortie DSP des médias n’est pas disponible."));
    },
  };
}
/** Neutralize the WebKit gain only after its app-owned native suppression/processing lease exists. */
export function dspMedia<
  T extends { volume: (value: number) => void; play: (current?: () => boolean) => Promise<void> },
>(create: () => T, dsp: ReturnType<typeof createMediaDsp>) {
  return () => {
    const media = create();
    return {
      ...media,
      sample(target: Float32Array) {
        return dsp.portable()
          ? dsp.sample(target)
          : "sample" in media && typeof media.sample === "function"
            ? media.sample(target)
            : false;
      },
      volume(value: number) {
        dsp.volume(value);
        media.volume(dsp.processing() ? 1 : value);
      },
      fadeVolume(value: number, remainingMs: number) {
        if (dsp.processing()) {
          dsp.volume(value);
          media.volume(1);
        } else if ("fadeVolume" in media && typeof media.fadeVolume === "function")
          media.fadeVolume(value, remainingMs);
        else media.volume(value);
      },
      async play(current = () => true) {
        if (!current()) return;
        await dsp.settled();
        if (!current()) return;
        if (dsp.processing()) media.volume(1);
        await media.play(current);
      },
    };
  };
}

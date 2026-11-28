/* Shared by the account document and the injected public-player frame. No native/account API. */
(function (scope) {
  async function bounded(operation) {
    const signal = AbortSignal.timeout(3000);
    let abort;
    try {
      return await Promise.race([
        operation,
        new Promise((_, reject) => {
          abort = () => reject(signal.reason);
          signal.addEventListener("abort", abort, { once: true });
        }),
      ]);
    } finally {
      if (abort) signal.removeEventListener("abort", abort);
    }
  }
  async function create(options) {
    const context = new AudioContext({ sampleRate: 48000 });
    if (context.sampleRate !== 48000) {
      await context.close();
      throw Error("Unsupported decoded-media clock");
    }
    const elements = new Map();
    const sources = new WeakMap();
    let token = "",
      closed = false,
      failed = false,
      fatal = false,
      sequence = 0,
      processor;
    let seedStopped = false;
    let firstResolve;
    const first = new Promise((resolve) => {
      firstResolve = resolve;
    });
    const voice = crypto.randomUUID();
    const deliver = (samples, serial, held) => {
      if (firstResolve) {
        firstResolve(Array.from(samples));
        firstResolve = undefined;
      }
      options.packet({
        token: held,
        voice,
        sequence: serial,
        active: [...elements.keys()].some((element) => !element.paused && !element.ended),
        route: options.route,
        samples: Array.from(samples),
      });
    };
    try {
      if (!context.audioWorklet) throw Error("AudioWorklet unavailable");
      let module = options.moduleUrl;
      let temporary;
      if (!module) {
        temporary = URL.createObjectURL(
          new Blob([options.moduleText], { type: "text/javascript" }),
        );
        module = temporary;
      }
      try {
        await bounded(context.audioWorklet.addModule(module));
      } finally {
        if (temporary) URL.revokeObjectURL(temporary);
      }
      processor = new AudioWorkletNode(context, "phemios-pcm", {
        numberOfInputs: 1,
        numberOfOutputs: 1,
        outputChannelCount: [2],
        channelCount: 2,
        channelCountMode: "explicit",
      });
      const fail = () => {
        failed = true;
        for (const element of elements.keys()) element.pause();
        options.error();
      };
      processor.onprocessorerror = () => {
        fatal = true;
        fail();
      };
      processor.port.onmessage = ({ data }) => {
        if (closed) return;
        if (data?.kind === "error") {
          fail();
          return;
        }
        if (data?.kind !== "pcm" || !(data.samples instanceof Float32Array)) return;
        try {
          deliver(data.samples, data.sequence, data.token);
        } finally {
          processor.port.postMessage({ kind: "buffer", buffer: data.samples.buffer }, [
            data.samples.buffer,
          ]);
        }
      };
    } catch (error) {
      // Some embedded-player CSPs reject custom worklet modules. Copy on that page's main
      // thread only; never weaken its CSP or run filters in this compatibility adapter.
      if (!options.compatibility || !context.createScriptProcessor) {
        await context.close();
        throw error;
      }
      processor = context.createScriptProcessor(1024, 2, 2);
      processor.onaudioprocess = ({ inputBuffer, outputBuffer }) => {
        for (let channel = 0; channel < outputBuffer.numberOfChannels; channel++)
          outputBuffer.getChannelData(channel).fill(0);
        if (closed) return;
        const left = inputBuffer.getChannelData(0),
          right = inputBuffer.numberOfChannels > 1 ? inputBuffer.getChannelData(1) : left;
        const samples = new Float32Array(left.length * 2);
        for (let i = 0; i < left.length; i++) {
          samples[i * 2] = left[i];
          samples[i * 2 + 1] = right[i];
        }
        deliver(samples, ++sequence, token);
      };
    }
    const mix = context.createGain();
    mix.connect(processor);
    processor.connect(context.destination);
    const seed = context.createConstantSource();
    seed.offset.value = 0;
    seed.connect(mix);
    seed.start();
    return {
      async prime(signal) {
        if (signal.aborted) throw signal.reason;
        if (closed || failed) throw Error("Decoded-media graph is unavailable");
        const timeout = AbortSignal.timeout(3000);
        let detach = () => {};
        const cancelled = new Promise((_, reject) => {
          const abort = () => reject(signal.aborted ? signal.reason : timeout.reason);
          signal.addEventListener("abort", abort, { once: true });
          timeout.addEventListener("abort", abort, { once: true });
          detach = () => {
            signal.removeEventListener("abort", abort);
            timeout.removeEventListener("abort", abort);
          };
        });
        try {
          await Promise.race([context.resume(), cancelled]);
          const block = await Promise.race([first, cancelled]);
          if (signal.aborted || timeout.aborted) throw signal.reason ?? timeout.reason;
          return block;
        } finally {
          detach();
          if (!seedStopped) {
            seedStopped = true;
            seed.stop();
            seed.disconnect();
          }
        }
      },
      async park() {
        for (const element of elements.keys()) element.pause();
        if (!closed) await bounded(context.suspend());
      },
      setToken(value) {
        if (token !== value) {
          token = value;
          if (!fatal) failed = false;
          processor.port?.postMessage({ kind: "token", token: value });
        }
        for (const [element, entry] of elements)
          if (element.paused) {
            entry.source.disconnect();
            entry.connected = false;
          }
      },
      async attach(element) {
        if (closed || failed) throw Error("Decoded-media graph is unavailable");
        let entry = elements.get(element) ?? sources.get(element);
        if (!entry) {
          entry = { source: context.createMediaElementSource(element), connected: false };
          sources.set(element, entry);
        }
        elements.set(element, entry);
        if (!entry.connected) {
          entry.source.connect(mix);
          entry.connected = true;
        }
        const attachment = (entry.attachment ?? 0) + 1;
        entry.attachment = attachment;
        await bounded(context.resume());
        return () => {
          if (entry.attachment !== attachment) return;
          entry.source.disconnect();
          entry.connected = false;
          elements.delete(element);
        };
      },
      async close() {
        if (closed) return;
        closed = true;
        for (const entry of elements.values()) entry.source.disconnect();
        elements.clear();
        mix.disconnect();
        processor.disconnect();
        processor.port?.close();
        await context.close();
      },
    };
  }
  Object.defineProperty(scope, "__phemiosCreatePcmCapture", {
    value: create,
    configurable: false,
    writable: false,
  });
})(globalThis);

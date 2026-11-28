/* This script runs only inside the official public player. It has no account or native IPC. */
const allowed =
  location.protocol === "https:" &&
  ((["www.youtube.com", "www.youtube-nocookie.com"].includes(location.hostname) &&
    location.pathname.startsWith("/embed/")) ||
    location.hostname === "embed.tidal.com");
if (allowed) {
  /* PHEMIOS_CAPTURE_CLIENT */
  let graph,
    token = "",
    creating,
    stopped = false,
    parked = false;
  const pending = new Set();
  const post = (data) => parent.postMessage(data, "*");
  const fail = () => {
    for (const element of document.querySelectorAll("audio,video")) element.pause();
    post({ type: "phemios-pcm-error", token });
  };
  const prepare = async (element) => {
    if (parked) {
      post({ type: "phemios-pcm-resume-requested", token });
      throw new DOMException("Parked media frame", "AbortError");
    }
    if (!token) {
      const timeout = AbortSignal.timeout(4000);
      await new Promise((resolve, reject) => {
        const ready = () => {
          timeout.removeEventListener("abort", abort);
          resolve();
        };
        const abort = () => {
          pending.delete(ready);
          reject(timeout.reason);
        };
        pending.add(ready);
        timeout.addEventListener("abort", abort, { once: true });
      });
    }
    if (stopped) throw new DOMException("Retired media frame", "AbortError");
    const held = token;
    creating ??= globalThis.__phemiosCreatePcmCapture({
      moduleText: __PHEMIOS_PCM_WORKLET__,
      route: "embedded",
      compatibility: true,
      packet: (packet) => post({ type: "phemios-pcm", packet }),
      error: fail,
    });
    graph ??= await creating;
    if (stopped || parked || !held || token !== held) {
      if (stopped) void graph.close();
      throw new DOMException("Retired media frame", "AbortError");
    }
    graph.setToken(token);
    await graph.attach(element);
    if (stopped || parked || token !== held)
      throw new DOMException("Retired media frame", "AbortError");
  };
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = async function () {
    try {
      await prepare(this);
      return await play.call(this);
    } catch (error) {
      if (error?.name === "AbortError") throw error;
      this.pause();
      fail();
      throw error;
    }
  };
  window.addEventListener("message", ({ source, data }) => {
    if (source === parent && data?.type === "phemios-pcm-park" && data.token === token && token) {
      parked = true;
      for (const element of document.querySelectorAll("audio,video")) element.pause();
      void (async () => {
        const active = graph ?? (await creating);
        await active?.park();
        post({ type: "phemios-pcm-parked", token: data.token });
      })().catch(fail);
      return;
    }
    if (
      source !== parent ||
      data?.type !== "phemios-pcm-enable" ||
      typeof data.token !== "string" ||
      (data.token !== "" && !/^[a-f0-9]{32}$/.test(data.token))
    )
      return;
    if (token !== data.token) parked = false;
    token = data.token;
    graph?.setToken(token);
    if (token) {
      for (const ready of pending) ready();
      pending.clear();
    }
  });
  const observe = new MutationObserver((changes) => {
    for (const change of changes)
      for (const item of change.addedNodes)
        if (item instanceof Element) {
          const nodes = [
            ...(item.matches("audio,video") ? [item] : []),
            ...item.querySelectorAll("audio,video"),
          ];
          for (const node of nodes)
            if (node.autoplay) {
              node.autoplay = false;
              void node.play().catch(() => {});
            }
        }
  });
  observe.observe(document, { subtree: true, childList: true });
  window.addEventListener(
    "pagehide",
    () => {
      stopped = true;
      observe.disconnect();
      void graph?.close();
    },
    { once: true },
  );
  post({ type: "phemios-pcm-ready" });
}

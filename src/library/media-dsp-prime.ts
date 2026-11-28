/** Establish this app's own WebKit audio client before a native tap is armed.
 * The zero-valued source is never an audible second player and is retired with its account.
 */
export async function primeMediaDecoder(signal: AbortSignal): Promise<() => void> {
  if (signal.aborted) throw signal.reason;
  const context = new AudioContext();
  const source = context.createConstantSource();
  source.offset.value = 0;
  source.connect(context.destination);
  source.start();
  let closed = false;
  const release = () => {
    if (closed) return;
    closed = true;
    source.stop();
    source.disconnect();
    if (context.state !== "closed")
      void context.close().catch(() => console.warn("Media audio context did not close"));
  };
  const timeout = AbortSignal.timeout(3000);
  let detach = () => {};
  const cancelled = new Promise<never>((_, reject) => {
    const abort = () => {
      release();
      reject(signal.aborted ? signal.reason : timeout.reason);
    };
    signal.addEventListener("abort", abort, { once: true });
    timeout.addEventListener("abort", abort, { once: true });
    detach = () => {
      signal.removeEventListener("abort", abort);
      timeout.removeEventListener("abort", abort);
    };
  });
  try {
    await Promise.race([context.resume(), cancelled]);
    if (signal.aborted || timeout.aborted) throw signal.reason ?? timeout.reason;
    return release;
  } catch (error) {
    release();
    throw error;
  } finally {
    detach();
  }
}

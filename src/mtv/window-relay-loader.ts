import relay from "./window-relay.js?url";
/** A compiled local relay supplies the popup's own message source without eval or remote scripts. */
export function prepareMtvRelay(target: Window): Promise<void> {
  const doc = target.document;
  if (doc.getElementById("phemios-mtv-relay")) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = doc.createElement("script");
    script.id = "phemios-mtv-relay";
    script.src = new URL(relay, location.href).href;
    script.onload = () => resolve();
    script.onerror = () => {
      script.remove();
      reject(Error("MTV window relay could not load."));
    };
    doc.head.append(script);
  });
}

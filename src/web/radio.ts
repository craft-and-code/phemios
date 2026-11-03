import { stationLogoAddresses } from "../radio/logo-addresses";
import { radioLogoType } from "../radio/logo-loader";
import { publicBytes, publicJson, publicText } from "./public-http";
const seeds = ["https://de1.api.radio-browser.info", "https://nl1.api.radio-browser.info"];
let mirrors = [...seeds].sort(() => Math.random() - 0.5),
  discovery: Promise<void> | undefined;
async function discover(signal: AbortSignal) {
  discovery ??= publicJson(`${mirrors[0]}/json/servers`, signal)
    .then((raw) => {
      if (!Array.isArray(raw)) return;
      const found = raw.flatMap((row) =>
        typeof row?.name === "string" && /^[a-z0-9-]+\.api\.radio-browser\.info$/.test(row.name)
          ? [`https://${row.name}`]
          : [],
      );
      if (found.length) mirrors = [...new Set(found)].sort(() => Math.random() - 0.5).slice(0, 8);
    })
    .catch(() => {
      discovery = undefined;
    });
  await discovery;
}
/** Fixed-provider directory calls; selected stations still use the existing validated media controller. */
export async function webRadio(
  command: string,
  args: Record<string, unknown>,
  signal: AbortSignal,
): Promise<unknown> {
  let path = "/json/stats";
  if (command === "radio_search") {
    const offset = Number(args.offset);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset > 1000000)
      throw new Error("Page radio invalide.");
    const query = new URLSearchParams({
      name: String(args.name ?? "").slice(0, 256),
      countrycode: String(args.country ?? ""),
      tag: String(args.tag ?? "").slice(0, 256),
      offset: String(offset),
      limit: "51",
      hidebroken: "true",
      order: "name",
      is_https: "true",
    });
    path = `/json/stations/search?${query}`;
  } else if (command === "radio_resolve") {
    const uuid = String(args.uuid);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(uuid))
      throw new Error("Station invalide.");
    path = `/json/url/${uuid}`;
  }
  if (command === "radio_image") {
    const uuid = String(args.uuid);
    if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(uuid))
      throw Error("Station invalide.");
    await discover(signal);
    let failure: unknown;
    let addresses: string[] = [];
    for (const base of mirrors.slice(0, 3)) {
      try {
        const rows = await publicJson(`${base}/json/stations/byuuid/${uuid}`, signal);
        const row = Array.isArray(rows) ? rows.find((row) => row.stationuuid === uuid) : undefined;
        addresses = stationLogoAddresses(row);
        if (!addresses.length) throw Error("Logo radio indisponible.");
        break;
      } catch (error) {
        failure = error;
        if (signal.aborted) throw error;
      }
    }
    for (const address of addresses) {
      try {
        const bytes = await publicBytes(address, signal, 256 * 1024);
        if (!radioLogoType(bytes.buffer)) throw Error("Logo radio illisible.");
        return bytes.buffer;
      } catch (error) {
        failure = error;
        if (signal.aborted) throw error;
      }
    }
    throw failure ?? Error("Logo radio indisponible.");
  }
  await discover(signal);
  let failure: unknown;
  for (const base of mirrors.slice(0, 3)) {
    if (signal.aborted) throw new Error("Action annulée.");
    try {
      return JSON.parse(await publicText(base + path, signal, 2 * 1024 * 1024));
    } catch (error) {
      failure = error;
    }
  }
  throw failure ?? new Error("Radio Browser indisponible.");
}

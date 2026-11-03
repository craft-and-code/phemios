import { publicMediaAddress } from "../platform/public-media-address";
/** Only directory metadata may supply image candidates; the homepage fallback stays on its origin. */
export function stationLogoAddresses(row: unknown): string[] {
  if (!row || typeof row !== "object") return [];
  const data = row as Record<string, unknown>;
  const primary = publicMediaAddress(data.favicon, 2048);
  const home = publicMediaAddress(data.homepage, 2048);
  return [
    ...new Set([
      ...(primary ? [primary.href] : []),
      ...(home ? [new URL("/favicon.ico", home).href] : []),
    ]),
  ];
}

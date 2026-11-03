import { expect, it, vi } from "vitest";
const port = vi.hoisted(() => ({ json: vi.fn(), bytes: vi.fn(), text: vi.fn() }));
vi.mock("./public-http", () => ({
  publicJson: port.json,
  publicBytes: port.bytes,
  publicText: port.text,
}));
import { webRadio } from "./radio";
import { stationLogoAddresses } from "../radio/logo-addresses";
it("uses the station homepage icon after the directory's stale image fails, without changing station identity", async () => {
  const uuid = "12345678-1234-1234-1234-123456789012";
  port.json.mockImplementation(async (url: string) =>
    url.endsWith("/json/servers")
      ? [{ name: "de1.api.radio-browser.info" }]
      : [
          {
            stationuuid: uuid,
            favicon: "https://station.example/old.png",
            homepage: "https://station.example/listen",
          },
        ],
  );
  const ico = new Uint8Array([0, 0, 1, 0, 1, 0, 16, 16]);
  port.bytes.mockRejectedValueOnce(Error("404")).mockResolvedValueOnce(ico);
  expect(await webRadio("radio_image", { uuid }, new AbortController().signal)).toBe(ico.buffer);
  expect(port.bytes.mock.calls.map(([url]) => url)).toEqual([
    "https://station.example/old.png",
    "https://station.example/favicon.ico",
  ]);
  expect(port.json.mock.calls.some(([url]) => String(url).includes(`/byuuid/${uuid}`))).toBe(true);
});
it("does not derive a fallback from credentials or private network addresses", () => {
  expect(
    stationLogoAddresses({ favicon: "file:///logo.png", homepage: "http://127.0.0.1/" }),
  ).toEqual([]);
  expect(stationLogoAddresses({ homepage: "https://user:pass@station.example/" })).toEqual([]);
  expect(
    stationLogoAddresses({
      favicon: "https://station.example/favicon.ico",
      homepage: "https://station.example/listen?x=1",
    }),
  ).toEqual(["https://station.example/favicon.ico"]);
});

import { expect, it, vi } from "vitest";
import { cloudinarySettings, readCloudinary, uploadShareCard } from "./cloudinary";
const settings = { cloud: "example-cloud", preset: "public_png" };
it("keeps only public upload configuration and refuses malformed storage", () => {
  expect(cloudinarySettings({ ...settings, api_secret: "never-kept" })).toEqual(settings);
  for (const bad of [
    null,
    {},
    { cloud: undefined, preset: "one" },
    { cloud: "../secret", preset: "one" },
  ])
    expect(() => cloudinarySettings(bad)).toThrow();
  expect(readCloudinary({ getItem: () => null, setItem() {}, removeItem() {} })).toBeUndefined();
});
it("uploads only the selected PNG with its preset and no credentials", async () => {
  const send = vi.fn<typeof fetch>().mockResolvedValue(
    new Response(
      JSON.stringify({
        secure_url: "https://res.cloudinary.com/example-cloud/image/upload/v1/card.png",
      }),
    ),
  );
  const abort = new AbortController(),
    blob = new Blob(["png fixture"], { type: "image/png" });
  expect(await uploadShareCard(blob, settings, abort.signal, send)).toContain(
    "res.cloudinary.com/example-cloud/",
  );
  const [url, request] = send.mock.calls[0]!;
  expect(url).toBe("https://api.cloudinary.com/v1_1/example-cloud/image/upload");
  expect(request?.credentials).toBe("omit");
  expect(request?.signal).toBe(abort.signal);
  const data = request?.body as FormData;
  expect([...data.keys()]).toEqual(["file", "upload_preset"]);
  expect((data.get("file") as File).type).toBe("image/png");
});
it("refuses HTTP errors, oversized replies and URLs outside the configured cloud", async () => {
  for (const reply of [
    new Response("refused", { status: 400 }),
    new Response("x".repeat(70000)),
    new Response(JSON.stringify({ secure_url: "https://other.invalid/card.png" })),
    new Response(
      JSON.stringify({ secure_url: "https://res.cloudinary.com/other/image/upload/card.png" }),
    ),
  ]) {
    await expect(
      uploadShareCard(
        new Blob(["png"], { type: "image/png" }),
        settings,
        new AbortController().signal,
        vi.fn<typeof fetch>().mockResolvedValue(reply),
      ),
    ).rejects.toThrow();
  }
  const send = vi.fn<typeof fetch>();
  await expect(
    uploadShareCard(
      new Blob(["jpg"], { type: "image/jpeg" }),
      settings,
      new AbortController().signal,
      send,
    ),
  ).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});

import { afterEach, expect, it, vi } from "vitest";
import { encodeHomeAvatar } from "./avatar";
import { homeAvatarMaximumMiB } from "./settings";
it("refuses oversized files before decoding with the same budget displayed by the picker", async () => {
  await expect(
    encodeHomeAvatar({ type: "image/png", size: homeAvatarMaximumMiB * 1024 * 1024 + 1 } as File),
  ).rejects.toThrow("16 Mio maximum");
  await expect(encodeHomeAvatar({ type: "image/svg+xml", size: 10 } as File)).rejects.toThrow(
    "PNG, JPEG ou WebP",
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
it("keeps detailed covers usable when WebP encoding silently falls back to PNG", async () => {
  const png = "data:image/png;base64," + "A".repeat(9000);
  const jpeg = "data:image/jpeg;base64," + "A".repeat(4000);
  const encode = vi.fn((type: string) => (type === "image/jpeg" ? jpeg : png));
  vi.stubGlobal(
    "Image",
    class {
      naturalWidth = 1200;
      naturalHeight = 1200;
      decoding = "";
      onload: (() => void) | undefined;
      set src(_value: string) {
        queueMicrotask(() => this.onload?.());
      }
    },
  );
  vi.stubGlobal("document", {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({ drawImage: vi.fn() }),
      toDataURL: encode,
    }),
  });
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:avatar-fixture");
  const revoke = vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
  await expect(encodeHomeAvatar({ type: "image/png", size: 500000 } as File)).resolves.toBe(jpeg);
  expect(encode).toHaveBeenCalledWith("image/jpeg", 0.85);
  expect(revoke).toHaveBeenCalledWith("blob:avatar-fixture");
});

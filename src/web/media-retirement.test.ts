import { expect, it, vi } from "vitest";
import { bindWebMediaRetirement } from "./media-retirement";
it("retires external browser audio synchronously with logout and releases its listener", () => {
  const target = new EventTarget(),
    stop = vi.fn(),
    dispose = bindWebMediaRetirement(stop, target);
  target.dispatchEvent(new Event("phemios-web-session-retired"));
  expect(stop).toHaveBeenCalledOnce();
  dispose();
  target.dispatchEvent(new Event("phemios-web-session-retired"));
  expect(stop).toHaveBeenCalledOnce();
});

import { createRoot, createSignal } from "solid-js";
import { afterEach, expect, it, vi } from "vitest";
import { createRecognition } from "./recognition";
import type { RecognitionReply } from "../library/track-recognition";

const native = vi.hoisted(() => ({
  startRecognition: vi.fn(),
  cancelRecognition: vi.fn(async () => {}),
  requestAede: vi.fn(),
}));
vi.mock("../platform/desktop", () => native);

function fixture(available = true) {
  return createRoot((dispose) => {
    const [route, setRoute] = createSignal("#/home");
    const listen = createRecognition({
      available: () => available,
      visible: () => route() === "#/identify",
      scope: () => "initial",
      owners: () => [],
      navigate: setRoute,
    });
    return { ...listen, setRoute, dispose };
  });
}
afterEach(() => vi.clearAllMocks());

it("does not activate the microphone when the page is opened by navigation", () => {
  const page = fixture();
  try {
    page.setRoute("#/identify");
    expect(page.state().kind).toBe("idle");
    expect(native.startRecognition).not.toHaveBeenCalled();
  } finally {
    page.dispose();
  }
});

it("refuses to start the microphone when identification is disabled", async () => {
  const page = fixture(false);
  try {
    page.setRoute("#/identify");
    await page.start();
    expect(page.state().kind).toBe("idle");
    expect(native.startRecognition).not.toHaveBeenCalled();
  } finally {
    page.dispose();
  }
});

it("cancels on leaving and discards a late native result after returning", async () => {
  let resolve!: (reply: RecognitionReply) => void;
  const reply = new Promise<RecognitionReply>((complete) => {
    resolve = complete;
  });
  native.startRecognition.mockReturnValueOnce(reply);
  const page = fixture();
  try {
    const pending = page.start();
    expect(page.state().kind).toBe("listening");
    page.setRoute("#/home");
    page.setRoute("#/identify");
    resolve({ status: "no_match" });
    await pending;
    expect(native.cancelRecognition).toHaveBeenCalledExactlyOnceWith(
      native.startRecognition.mock.calls[0]?.[0],
    );
    expect(page.state().kind).toBe("idle");
  } finally {
    page.dispose();
  }
});

import { createRoot, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { HomeSignInView } from "./HomeSignInView";

function mountPrompt(initiallyOpen = false) {
  const [ready, setReady] = createSignal(false),
    [opened, setOpened] = createSignal(initiallyOpen);
  const connect = vi.fn(() => setOpened(true));
  const dispose = createRoot((dispose) => {
    HomeSignInView({
      get ready() {
        return ready();
      },
      get opened() {
        return opened();
      },
      onConnect: connect,
    });
    return dispose;
  });
  return { connect, setReady, setOpened, dispose };
}

describe("anonymous Home sign-in", () => {
  it("waits for session restoration without reacting to visibility changes alone", () => {
    const prompt = mountPrompt();
    try {
      expect(prompt.connect).not.toHaveBeenCalled();
      prompt.setReady(true);
      expect(prompt.connect).toHaveBeenCalledTimes(1);
      prompt.setOpened(false);
      expect(prompt.connect).toHaveBeenCalledTimes(1);
    } finally {
      prompt.dispose();
    }
  });

  it("preserves an open form after failed sign-in and opens after logout settles", () => {
    const prompt = mountPrompt(true);
    try {
      prompt.setReady(true);
      prompt.setReady(false);
      prompt.setReady(true);
      expect(prompt.connect).not.toHaveBeenCalled();
      prompt.setReady(false);
      prompt.setOpened(false);
      expect(prompt.connect).not.toHaveBeenCalled();
      prompt.setReady(true);
      expect(prompt.connect).toHaveBeenCalledTimes(1);
    } finally {
      prompt.dispose();
    }
  });
});

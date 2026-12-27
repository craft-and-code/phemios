import { createRoot, createSignal } from "solid-js";
import { describe, expect, it, vi } from "vitest";
import { HomeSignInView } from "./HomeSignInView";

const access = vi.hoisted(() => ({
  render: vi.fn((_props: { anonymous?: boolean; onConnect?: () => void }) => "sign-in access"),
}));
vi.mock("./AccountAccessState", () => ({ AccountAccessState: access.render }));

function mountPrompt(initiallyOpen = false) {
  const [ready, setReady] = createSignal(false),
    [opened, setOpened] = createSignal(initiallyOpen);
  const connect = vi.fn(() => setOpened(true));
  let content: unknown;
  const dispose = createRoot((dispose) => {
    content = HomeSignInView({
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
  const view = () => (typeof content === "function" ? (content() as unknown) : content);
  return { connect, setReady, setOpened, dispose, view };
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

  it("keeps a way back to sign-in after the dialog is cancelled", () => {
    const prompt = mountPrompt();
    try {
      expect(prompt.view()).toBeFalsy();
      prompt.setReady(true);
      prompt.setOpened(false);
      expect(prompt.view()).toBe("sign-in access");
      const props = access.render.mock.lastCall![0];
      expect(props.anonymous).toBe(true);
      props.onConnect?.();
      expect(prompt.connect).toHaveBeenCalledTimes(2);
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

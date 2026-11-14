import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { DoctorOverviewView } from "../../../src/components/DoctorOverviewView";
import overview, { Cards } from "./DoctorOverview.stories";

const meta = { ...overview, title: "Diagnostic/OverviewReview" } satisfies Meta<
  typeof DoctorOverviewView
>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Compact: Story = { ...Cards, parameters: { panelHeight: 340 } };
export const LargeTotals: Story = {
  args: {
    credits: {
      recordings: { credited: 1234567, total: 2345678 },
      editions: { credited: 123456, total: 234567 },
    },
  },
  play: async ({ canvasElement }) => {
    for (const content of canvasElement.querySelectorAll(".doctor-card-content")) {
      expect(content.scrollWidth).toBeLessThanOrEqual(content.clientWidth);
      const box = content.getBoundingClientRect();
      for (const value of content.querySelectorAll("dt, dd")) {
        expect(value.getBoundingClientRect().right).toBeLessThanOrEqual(box.right + 1);
        expect(value.getBoundingClientRect().left).toBeGreaterThanOrEqual(box.left - 1);
      }
    }
    const label = canvasElement.querySelector(".doctor-art-credits ~ .doctor-card-content dt")!;
    const word = label.textContent!.split(/\s/)[0]!;
    const range = canvasElement.ownerDocument.createRange();
    range.setStart(label.firstChild!, 0);
    range.setEnd(label.firstChild!, word.length);
    expect(range.getClientRects()).toHaveLength(1);
    canvasElement.dataset.doctorChecked = "passed";
  },
};
export const Lifecycle: Story = {
  render: (args) => {
    const [mounted, setMounted] = createSignal(true);
    return (
      <>
        <button type="button" onClick={() => setMounted(!mounted())}>
          Afficher le diagnostic de test
        </button>
        <main style={{ width: "100%", height: "680px" }}>
          <section class="page result-page doctor-page doctor-index">
            <Show when={mounted()}>
              <DoctorOverviewView {...args} />
            </Show>
          </section>
        </main>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const doc = canvasElement.ownerDocument;
    const first = canvasElement.querySelector(".doctor-art-orbit")!;
    await waitFor(() => expect(getComputedStyle(first).animationPlayState).toBe("running"));
    const descriptor = Object.getOwnPropertyDescriptor(doc, "hidden");
    try {
      Object.defineProperty(doc, "hidden", { configurable: true, value: true });
      doc.dispatchEvent(new Event("visibilitychange"));
      expect(getComputedStyle(first).animationPlayState).toBe("paused");
      Object.defineProperty(doc, "hidden", { configurable: true, value: false });
      doc.dispatchEvent(new Event("visibilitychange"));
      expect(getComputedStyle(first).animationPlayState).toBe("running");
      const button = within(canvasElement).getByRole("button", {
        name: "Afficher le diagnostic de test",
      });
      await userEvent.click(button);
      expect(canvasElement.querySelectorAll(".doctor-overview-card")).toHaveLength(0);
      expect(first.getAnimations()).toHaveLength(0);
      await userEvent.click(button);
      await waitFor(() =>
        expect(
          getComputedStyle(canvasElement.querySelector(".doctor-art-orbit")!).animationPlayState,
        ).toBe("running"),
      );
    } finally {
      if (descriptor) Object.defineProperty(doc, "hidden", descriptor);
      else Reflect.deleteProperty(doc, "hidden");
      doc.dispatchEvent(new Event("visibilitychange"));
    }
    canvasElement.dataset.doctorChecked = "passed";
  },
};

export const ArtworkAndApplication: Story = {
  play: async ({ canvasElement }) => {
    const artwork = canvasElement.querySelector(".doctor-art-artwork")!;
    const application = canvasElement.querySelector(".doctor-art-application")!;
    const gallery = [...artwork.querySelectorAll(".doctor-art-frame")];
    const log = [...application.querySelectorAll(".doctor-art-log")];
    const status = application.querySelector(".doctor-art-status-mark")!;
    expect(gallery).toHaveLength(3);
    expect(log).toHaveLength(3);
    const cards = [artwork, application];
    const scroller = canvasElement.querySelector<HTMLElement>(".doctor-overview-scroll")!;
    for (const illustration of cards) {
      illustration.closest("section")!.scrollIntoView({ block: "start", behavior: "instant" });
      await waitFor(() =>
        expect(illustration.closest<HTMLElement>("section")!.dataset.visible).toBe("true"),
      );
      const frame = illustration.getBoundingClientRect();
      const orbit = illustration.querySelector(".doctor-art-orbit");
      const halo = illustration.querySelector(".doctor-art-halo");
      expect(orbit).toBeVisible();
      expect(halo).toBeVisible();
      expect(orbit!.getBoundingClientRect().width).toBeGreaterThan(
        halo!.getBoundingClientRect().width,
      );
      const scene = illustration.querySelector(".doctor-art-scene")!.getBoundingClientRect();
      expect(scene.width).toBeLessThanOrEqual(halo!.getBoundingClientRect().width * 1.15);
      for (const shape of illustration.querySelectorAll(".doctor-art-frame")) {
        const rect = shape.getBoundingClientRect();
        expect(rect.left).toBeGreaterThanOrEqual(frame.left);
        expect(rect.right).toBeLessThanOrEqual(frame.right);
        expect(rect.top).toBeGreaterThanOrEqual(frame.top);
        expect(rect.bottom).toBeLessThanOrEqual(frame.bottom);
      }
    }
    const left = gallery[0]!.parentElement!;
    const mark = (node: Element) => Number(getComputedStyle(node).opacity);
    if (matchMedia("(prefers-reduced-motion: no-preference)").matches) {
      const animations = cards.flatMap((card) => card.getAnimations({ subtree: true }));
      for (const animation of animations) {
        animation.pause();
        animation.currentTime = 0;
      }
      const stacked = left.getBoundingClientRect().left;
      expect(log.map(mark)).toEqual([0, 0, 0]);
      expect(mark(status)).toBe(0);
      for (const animation of animations) animation.currentTime = 1400;
      expect(mark(log[0]!)).toBeGreaterThan(mark(log[1]!));
      expect(mark(log[2]!)).toBe(0);
      for (const animation of animations) animation.currentTime = 3210;
      expect(left.getBoundingClientRect().left).toBeLessThan(stacked - 5);
      expect(log.map(mark)).toEqual([0.72, 0.72, 0.72]);
      expect(mark(status)).toBe(1);
    } else {
      expect(cards.flatMap((card) => card.getAnimations({ subtree: true }))).toHaveLength(0);
      expect(log.map(mark)).toEqual([0.72, 0.72, 0.72]);
      expect(mark(status)).toBe(1);
    }
    scroller.scrollTo({ top: 0, behavior: "instant" });
    canvasElement.dataset.doctorChecked = "passed";
  },
};

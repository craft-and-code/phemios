import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { DoctorOverviewView } from "../../../src/components/DoctorOverviewView";

const meta = {
  title: "Diagnostic/Overview",
  component: DoctorOverviewView,
  parameters: { layout: "fullscreen" },
  args: {
    admin: true,
    health: { error: 2, warning: 12, info: 34 },
    credits: { recordings: { credited: 420, total: 600 }, editions: { credited: 28, total: 40 } },
  },
  render: (args, context) => (
    <main style={{ width: "100%", height: `${Number(context.parameters.panelHeight ?? 680)}px` }}>
      <section class="page result-page doctor-page doctor-index">
        <DoctorOverviewView {...args} />
      </section>
    </main>
  ),
} satisfies Meta<typeof DoctorOverviewView>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Cards: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getAllByRole("link")).toHaveLength(9);
    expect(
      canvas.getByRole("region", { name: "Visuels de la bibliothèque" }).querySelector("a"),
    ).toHaveAttribute("href", "#/doctor/artwork");
    expect(
      canvas.getByRole("region", { name: "État de l’application" }).querySelector("a"),
    ).toHaveAttribute("href", "#/doctor/application");
    const artwork = canvas.getByRole("region", { name: "Visuels de la bibliothèque" });
    const library = canvas.getByRole("region", { name: "État de la bibliothèque" });
    const cardGradient = getComputedStyle(library).backgroundImage;
    expect(cardGradient).toContain("linear-gradient");
    expect(getComputedStyle(artwork).backgroundImage).toBe(cardGradient);
    const light = getComputedStyle(artwork.querySelector(".doctor-card-art")!);
    expect(light.backgroundImage).toContain("radial-gradient(circle closest-side");
    expect(light.backgroundSize).toMatch(/^(\d+px) \1$/);
    const scroller = canvasElement.querySelector(".doctor-overview-scroll") as HTMLElement;
    const cards = [...canvasElement.querySelectorAll<HTMLElement>(".doctor-overview-card")];
    const frame = scroller.getBoundingClientRect();
    const first = cards[0]!.getBoundingClientRect();
    expect(Math.abs(first.height - scroller.clientHeight)).toBeLessThan(2);
    for (const card of cards) {
      const art = getComputedStyle(card.querySelector(".doctor-card-art")!);
      expect(art.backgroundImage).toBe(light.backgroundImage);
      expect(art.backgroundSize).toBe(light.backgroundSize);
      const box = card.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(frame.left);
      expect(box.right).toBeLessThanOrEqual(frame.right + 1);
      const link = card.querySelector("a")!.getBoundingClientRect();
      expect(link.bottom).toBeLessThanOrEqual(box.bottom);
      expect(link.height).toBeGreaterThanOrEqual(32);
      const symbol = card.querySelector(".doctor-art-symbol > svg");
      if (symbol) {
        const halo = card.querySelector(".doctor-art-halo")!.getBoundingClientRect();
        const icon = symbol.getBoundingClientRect();
        expect(icon.width).toBeLessThanOrEqual(halo.width * 0.8);
        expect(icon.height).toBeLessThanOrEqual(halo.height * 0.8);
      }
      if (scroller.clientHeight > 500) {
        const content = card.querySelector(".doctor-card-content")!;
        expect(content.scrollHeight).toBeLessThanOrEqual(content.clientHeight);
      }
    }
    const firstRow = cards.filter((card) => card.offsetTop === cards[0]!.offsetTop);
    for (const card of firstRow) {
      expect(
        Math.abs(
          card.querySelector("h2")!.getBoundingClientRect().top -
            firstRow[0]!.querySelector("h2")!.getBoundingClientRect().top,
        ),
      ).toBeLessThan(1);
      expect(
        Math.abs(
          card.querySelector("p")!.getBoundingClientRect().top -
            firstRow[0]!.querySelector("p")!.getBoundingClientRect().top,
        ),
      ).toBeLessThan(1);
    }
    const creditLabel = canvas
      .getByRole("region", { name: "Couverture des crédits" })
      .querySelector("dt")!;
    expect(parseFloat(getComputedStyle(creditLabel).lineHeight)).toBeGreaterThanOrEqual(
      parseFloat(getComputedStyle(creditLabel).fontSize) * 1.45,
    );
    expect(
      frame.right - Math.max(...cards.map((card) => card.getBoundingClientRect().right)),
    ).toBeGreaterThanOrEqual(12);
    const reportLink = cards[0]!.querySelector("a")!;
    await userEvent.hover(reportLink);
    expect(getComputedStyle(reportLink).textDecorationLine).toBe("none");
    await userEvent.unhover(reportLink);
    await waitFor(() => expect(cards[0]!.dataset.visible).toBe("true"));
    const nextRow = cards.find((card) => card.offsetTop > cards[0]!.offsetTop);
    if (nextRow) {
      expect(nextRow.dataset.visible).not.toBe("true");
      const target = nextRow.offsetTop - cards[0]!.offsetTop;
      scroller.scrollTo({ top: target, behavior: "instant" });
      await waitFor(() => expect(Math.abs(scroller.scrollTop - target)).toBeLessThan(2));
      await waitFor(() => expect(nextRow.dataset.visible).toBe("true"));
      expect(Math.abs(nextRow.getBoundingClientRect().top - frame.top)).toBeLessThan(2);
      await waitFor(() => expect(cards[0]!.dataset.visible).toBe("false"));
      scroller.scrollTo({ top: 0, behavior: "instant" });
    }
    canvasElement.dataset.doctorChecked = "passed";
  },
};
export const TallWindow: Story = {
  ...Cards,
  parameters: { panelHeight: 1040 },
};

export const Listener: Story = {
  args: { admin: false },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getAllByRole("link")).toHaveLength(7);
    expect(canvas.queryByRole("region", { name: "Intégrité des fichiers" })).toBeNull();
    expect(canvas.queryByRole("region", { name: "Doublons de la bibliothèque" })).toBeNull();
    canvasElement.dataset.doctorChecked = "passed";
  },
};
export const Pending: Story = {
  args: { health: undefined, credits: undefined },
  play: async ({ canvasElement }) => {
    expect(canvasElement.querySelectorAll("dd")).toHaveLength(0);
    expect(within(canvasElement).getAllByRole("link")).toHaveLength(9);
    canvasElement.dataset.doctorChecked = "passed";
  },
};
export const ShortWindow: Story = {
  ...Cards,
  parameters: { panelHeight: 420 },
  args: {
    healthFeedback: (
      <p role="alert">
        Le rapport est temporairement indisponible. Réessayez dans quelques instants.
      </p>
    ),
  },
};

export const RoleChange: Story = {
  render: (args) => {
    const [admin, setAdmin] = createSignal(false);
    return (
      <>
        <button type="button" onClick={() => setAdmin(!admin())}>
          Changer le rôle de test
        </button>
        <main style={{ width: "100%", height: "680px" }}>
          <section class="page result-page doctor-page doctor-index">
            <DoctorOverviewView {...args} admin={admin()} />
          </section>
        </main>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getAllByRole("link")).toHaveLength(7);
    await userEvent.click(canvas.getByRole("button", { name: "Changer le rôle de test" }));
    expect(canvas.getAllByRole("link")).toHaveLength(9);
    const card = canvas.getByRole("region", { name: "Intégrité des fichiers" });
    card.scrollIntoView({ block: "start", behavior: "instant" });
    await waitFor(() => expect(card.dataset.visible).toBe("true"));
    await userEvent.click(canvas.getByRole("button", { name: "Changer le rôle de test" }));
    expect(canvas.getAllByRole("link")).toHaveLength(7);
    canvasElement.dataset.doctorChecked = "passed";
  },
};

export const Illustrations: Story = {
  play: async ({ canvasElement }) => {
    const credit = canvasElement.querySelector(".doctor-art-credits")!;
    const integrity = canvasElement.querySelector(".doctor-art-integrity")!;
    integrity.scrollIntoView({ block: "start", behavior: "instant" });
    await waitFor(() =>
      expect(integrity.closest<HTMLElement>(".doctor-overview-card")!.dataset.visible).toBe("true"),
    );
    const animations = [
      ...credit.getAnimations({ subtree: true }),
      ...integrity.getAnimations({ subtree: true }),
    ];
    const retained = animations.map((animation) => ({
      animation,
      time: animation.currentTime,
      state: animation.playState,
    }));
    for (const animation of animations) animation.pause();
    try {
      for (const time of [0, 2000, 4000]) {
        for (const animation of animations) animation.currentTime = time;
        const scan = integrity.querySelector(".doctor-art-scan")!.getBoundingClientRect();
        const reveal = integrity.querySelector<SVGRectElement>(".doctor-art-reveal")!;
        const boundary = new DOMPoint(
          0,
          reveal.y.baseVal.value + reveal.height.baseVal.value,
        ).matrixTransform(reveal.getScreenCTM()!);
        const shield = integrity.querySelector(".doctor-art-shield > svg")!.getBoundingClientRect();
        expect(Math.abs(scan.top - boundary.y)).toBeLessThan(1);
        const center = (shield.top + shield.bottom) / 2;
        if (time === 0) expect(scan.top).toBeLessThan(center);
        if (time === 4000) expect(scan.top).toBeGreaterThan(center);
        for (const connector of credit.querySelectorAll<SVGPathElement>(
          ".doctor-credit-connector",
        )) {
          const point = connector
            .getPointAtLength(connector.getTotalLength())
            .matrixTransform(connector.getScreenCTM()!);
          for (const square of credit.querySelectorAll("rect")) {
            const box = square.getBoundingClientRect();
            const distance = Math.hypot(
              Math.max(box.left - point.x, 0, point.x - box.right),
              Math.max(box.top - point.y, 0, point.y - box.bottom),
            );
            expect(distance).toBeGreaterThan(4);
          }
        }
      }
    } finally {
      for (const { animation, time, state } of retained) {
        animation.currentTime = time;
        if (state === "running") animation.play();
      }
    }
    const badge = canvasElement.querySelector(".doctor-art-health rect")!.getBoundingClientRect();
    expect(Math.abs(badge.width - badge.height)).toBeLessThan(1);
    expect(getComputedStyle(integrity.querySelector(".doctor-art-shield-dim")!).opacity).toBe(
      "0.24",
    );
    (canvasElement.querySelector(".doctor-overview-scroll") as HTMLElement).scrollTo({
      top: 0,
      behavior: "instant",
    });
    canvasElement.dataset.doctorChecked = "passed";
  },
};

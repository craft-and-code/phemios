import {
  CATALOGUE_APPEND_SIZE,
  CATALOGUE_PREFETCH_LIMIT,
} from "../../../src/library/catalogue-window";
import { createSignal, For, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, waitFor, within, userEvent } from "storybook/test";
import { CatalogueTail } from "../../../src/components/CatalogueTail";
import { PageLoader } from "../../../src/components/PageLoader";
import { PersonalArtwork } from "../../../src/components/PersonalArtwork";
import { homeItems } from "../fixtures/home-dashboard";
import { ResultCount } from "../../../src/components/ResultCount";

function Labels(props: { total: number }) {
  const [count, setCount] = createSignal(50);
  const [busy, setBusy] = createSignal(false);
  const load = async () => {
    if (busy()) return;
    setBusy(true);
    await new Promise<void>((resolve) => setTimeout(resolve, 40));
    setCount((previous) => Math.min(previous + CATALOGUE_APPEND_SIZE, props.total));
    setBusy(false);
  };
  return (
    <section>
      <ResultCount value={props.total} />
      <main aria-label="Labels" style={{ height: "270px", overflow: "auto" }}>
        <ul>
          <For each={Array.from({ length: count() }, (_, index) => index + 1)}>
            {(index) => <li style={{ "min-height": "28px" }}>Label {index}</li>}
          </For>
        </ul>
        <Show when={count() < props.total}>
          <CatalogueTail
            busy={busy()}
            prefetch={props.total <= CATALOGUE_PREFETCH_LIMIT}
            onMore={() => void load()}
            onRetry={() => void load()}
          />
        </Show>
      </main>
    </section>
  );
}

const meta = { title: "Data/CatalogueTail", render: () => <Labels total={5000} /> } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const LargeCatalogue: Story = {
  play: async ({ canvasElement }) => {
    const viewport = canvasElement.querySelector("main")!;
    expect(viewport.querySelectorAll("li")).toHaveLength(50);
    const first = viewport.querySelector("li");
    viewport.scrollTo(0, viewport.scrollHeight - viewport.clientHeight - 200);
    await waitFor(() => expect(viewport.querySelectorAll("li")).toHaveLength(250));
    expect(viewport.querySelector("li")).toBe(first);
    expect(canvasElement.querySelector("nav")).toBeNull();
    expect(viewport.scrollHeight - viewport.clientHeight - viewport.scrollTop).toBeGreaterThan(320);
    canvasElement.dataset.catalogueTailChecked = "passed";
  },
};

export const SmallCatalogue: Story = {
  render: () => <Labels total={94} />,
  play: async ({ canvasElement }) => {
    const viewport = canvasElement.querySelector("main")!;
    const first = viewport.querySelector("li");
    expect(viewport.scrollTop).toBe(0);
    expect(viewport.querySelector("[role=status]")).toBeNull();
    await waitFor(() => expect(viewport.querySelectorAll("li")).toHaveLength(94));
    expect(viewport.querySelector("li")).toBe(first);
    expect(viewport.scrollTop).toBe(0);
    canvasElement.dataset.catalogueTailChecked = "passed";
  },
};

export const NearbyArtwork: Story = {
  render: () => {
    const albums = homeItems("album", 150);
    const [waiting, setWaiting] = createSignal(false);
    return (
      <>
        <button onClick={() => setWaiting(!waiting())}>Changer de vue</button>
        <main style={{ height: "390px", overflow: "auto" }}>
          <Show when={waiting()}>
            <PageLoader deferred inline />
          </Show>
          <div class="album-grid">
            <For each={albums}>
              {(album) => {
                const [seen, setSeen] = createSignal(false);
                return (
                  <PersonalArtwork
                    reference={album.id}
                    observe={(_ref, approaching) => {
                      if (approaching) setSeen(true);
                    }}
                  >
                    <div
                      class="artwork real-art"
                      data-artwork-id={album.id}
                      style={{ "aspect-ratio": "1" }}
                    >
                      <Show when={seen()}>
                        <img src={album.image} alt="" decoding="async" />
                      </Show>
                    </div>
                  </PersonalArtwork>
                );
              }}
            </For>
          </div>
        </main>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const viewport = canvasElement.querySelector("main")!;
    const cards = [...viewport.querySelectorAll<HTMLElement>("[data-artwork-id]")];
    expect(cards).toHaveLength(150);
    const first = cards[0]!;
    const near = cards.find((card) => {
      const gap = card.getBoundingClientRect().top - viewport.getBoundingClientRect().bottom;
      return gap > 110 && gap < 400;
    })!;
    const distant = cards.at(-1)!;
    expect(near).toBeDefined();
    await waitFor(() => expect(near.querySelector("img")).toBeInTheDocument());
    expect(distant.querySelector("img")).toBeNull();
    const firstImage = first.querySelector("img")!;
    viewport.scrollTop = viewport.scrollHeight;
    await waitFor(() => expect(distant.querySelector("img")).toBeInTheDocument());
    viewport.scrollTop = 0;
    expect(first.querySelector("img")).toBe(firstImage);

    const navigation = within(canvasElement).getByRole("button", { name: "Changer de vue" });
    await userEvent.click(navigation);
    expect(viewport.querySelector(".page-loader")).not.toBeVisible();
    await waitFor(() => expect(viewport.querySelector(".page-loader")).toBeVisible());
    await userEvent.click(navigation);
    expect(viewport.querySelector(".page-loader")).toBeNull();
    canvasElement.dataset.nearbyArtworkChecked = "passed";
  },
};

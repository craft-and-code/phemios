import {
  CATALOGUE_APPEND_SIZE,
  CATALOGUE_PREFETCH_LIMIT,
} from "../../../src/library/catalogue-window";
import { createSignal, For, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, waitFor } from "storybook/test";
import { CatalogueTail } from "../../../src/components/CatalogueTail";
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

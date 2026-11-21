import { createSignal, For, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { CatalogActions } from "../../../src/components/CatalogActions";
import { StickyHeader } from "../../../src/components/StickyHeader";
import { CatalogueTail } from "../../../src/components/CatalogueTail";
import { PageLoader } from "../../../src/components/PageLoader";

function SortScroll(props: {
  asynchronous?: boolean;
  nested?: boolean;
  scoped?: boolean;
  progressive?: boolean;
}) {
  const [reverse, setReverse] = createSignal(false);
  const [pending, setPending] = createSignal(false);
  const [count, setCount] = createSignal(100);
  const [appending, setAppending] = createSignal(false);
  const rows = Array.from({ length: 100 }, (_, id) => ({ id, name: `Album ${id + 1}` }));
  const reorder = async () => {
    setReverse(!reverse());
    if (props.asynchronous || props.progressive) {
      setPending(true);
      await new Promise<void>((resolve) => setTimeout(resolve, 80));
      if (props.progressive) setCount(25);
      setPending(false);
    }
  };
  const results = () => (
    <Show when={!pending()} fallback={<PageLoader />}>
      <>
        <ol style={{ margin: "0", padding: "0", "list-style": "none" }}>
          <For each={(reverse() ? [...rows].reverse() : rows).slice(0, count())}>
            {(row) => (
              <li
                style={{ height: "40px", "border-bottom": "1px solid var(--border)" }}
                data-row={row.id}
              >
                {row.name}
              </li>
            )}
          </For>
        </ol>
        <Show when={props.progressive && count() < rows.length}>
          <CatalogueTail
            rendered={count()}
            busy={appending()}
            onRetry={() => {}}
            onMore={() => {
              if (appending()) return;
              setAppending(true);
              setTimeout(() => {
                setCount((value) => Math.min(rows.length, value + 25));
                setAppending(false);
              }, 30);
            }}
          />
        </Show>
      </>
    </Show>
  );
  return (
    <main style={{ height: "380px", overflow: props.nested || props.scoped ? "hidden" : "auto" }}>
      <section class="page result-page" data-sort-scope={props.scoped ? "" : undefined}>
        <StickyHeader>
          <CatalogActions
            reverse={reverse()}
            compact={false}
            onReverse={() => void reorder()}
            onCompact={() => {}}
          />
        </StickyHeader>
        <Show when={props.nested || props.scoped} fallback={results()}>
          <div
            data-navigation-scroll={!props.scoped ? "" : undefined}
            data-sort-scroll={props.scoped ? "" : undefined}
            style={{ height: "280px", overflow: "auto" }}
          >
            {results()}
          </div>
        </Show>
      </section>
    </main>
  );
}
const meta = { title: "Navigation/SortScroll", component: SortScroll } satisfies Meta<
  typeof SortScroll
>;
export default meta;
type Story = StoryObj<typeof meta>;
const checkScroll: NonNullable<Story["play"]> = async ({ canvasElement, args }) => {
  const main = canvasElement.querySelector("main")!;
  const viewport =
    canvasElement.querySelector<HTMLElement>("[data-navigation-scroll], [data-sort-scroll]") ??
    main;
  const button = within(canvasElement).getByRole("button", {
    name: "Inverser l’ordre alphabétique",
  });
  viewport.scrollTo({ top: args.progressive ? 2100 : 630, behavior: "instant" });
  const top = viewport.scrollTop;
  expect(top).toBeGreaterThan(600);
  for (const keyboard of [false, true]) {
    if (keyboard) await userEvent.keyboard("{Enter}");
    else await userEvent.click(button);
    await waitFor(() => expect(canvasElement.querySelector(".page-loader")).toBeNull());
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    await waitFor(() => expect(viewport.scrollTop).toBeCloseTo(top, 0));
    expect(button).toHaveFocus();
    expect(button).toHaveAttribute("aria-pressed", keyboard ? "false" : "true");
    expect(viewport.querySelector("li")?.textContent).toBe(keyboard ? "Album 1" : "Album 100");
    if (args.nested || args.scoped) expect(main.scrollTop).toBe(0);
  }
  canvasElement.dataset.sortScrollChecked = "passed";
};
export const LocalRows: Story = { play: checkScroll };
export const AsynchronousRows: Story = { args: { asynchronous: true }, play: checkScroll };
export const NestedRows: Story = { args: { asynchronous: true, nested: true }, play: checkScroll };

export const ScopedRows: Story = { args: { asynchronous: true, scoped: true }, play: checkScroll };

export const RapidRows: Story = {
  args: { asynchronous: true },
  play: async ({ canvasElement }) => {
    const viewport = canvasElement.querySelector("main")!;
    const button = within(canvasElement).getByRole("button", {
      name: "Inverser l’ordre alphabétique",
    });
    viewport.scrollTo({ top: 630, behavior: "instant" });
    await userEvent.click(button);
    await userEvent.keyboard("{Enter}");
    await waitFor(() => expect(canvasElement.querySelector(".page-loader")).toBeNull());
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );
    expect(viewport.scrollTop).toBeCloseTo(630, 0);
    expect(button).toHaveAttribute("aria-pressed", "false");
    canvasElement.dataset.sortScrollChecked = "passed";
  },
};

export const ProgressiveRows: Story = { args: { progressive: true }, play: checkScroll };

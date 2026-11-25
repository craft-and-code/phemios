import { createSignal, For, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { ArtistDiscographySection } from "../../../src/components/ArtistDiscographySection";
import { AlbumCardView } from "../../../src/components/AlbumCardView";
import { Icon } from "../../../src/components/Icon";
import { ReleaseTypeFilter } from "../../../src/components/ReleaseTypeFilter";

const meta = {
  title: "Catalog/ArtistDiscography",
  component: ArtistDiscographySection,
  args: {
    hasEditions: true,
    count: 1,
    missingCount: 4,
    canHide: true,
    busy: false,
    onHide: () => {},
    children: null,
  },
  render: (args) => {
    const [missing, setMissing] = createSignal(args.missingCount);
    const [busy, setBusy] = createSignal(false);
    const [owned, setOwned] = createSignal(args.hasEditions);
    return (
      <section class="page artist-content">
        <ArtistDiscographySection
          {...args}
          hasEditions={owned()}
          missingCount={missing()}
          busy={busy()}
          onHide={() => setBusy(true)}
        >
          <div class="album-grid" style={{ "--album-cover-min": "140px" }}>
            <For
              each={[
                ...(owned() ? [{ title: "Evening sessions", missing: false }] : []),
                ...Array.from({ length: missing() }, (_, index) => ({
                  title: `Studio session ${index + 1}`,
                  missing: true,
                })),
              ]}
            >
              {(album) => (
                <div classList={{ "missing-album": album.missing }}>
                  <AlbumCardView
                    href="#fixture"
                    title={album.title}
                    year={2026}
                    actions={null}
                    artwork={
                      <div class="artwork">
                        <Icon name="disc" />
                        <Show when={album.missing}>
                          <span class="missing-mark">
                            <Icon name="missing" />
                            <span>Manquant</span>
                          </span>
                        </Show>
                      </div>
                    }
                  />
                </div>
              )}
            </For>
          </div>
          <div class="missing-status">
            <p class="missing-notice cover-status">
              Pochettes chargées : 0 · indisponibles : {missing()} · échecs : 0
            </p>
            <details>
              <summary>Suggestions masquées (2)</summary>
              <p>Studio sessions archivées</p>
            </details>
          </div>
        </ArtistDiscographySection>
        <h2>Concerts</h2>
        <p>Night on stage · 2025</p>
        <div class="settings-actions">
          <button onClick={() => setOwned(!owned())}>Basculer les albums possédés</button>
          <button
            disabled={!busy()}
            onClick={() => {
              setMissing(0);
              setBusy(false);
            }}
          >
            Terminer le masquage simulé
          </button>
          <button onClick={() => setMissing(missing() + 1)}>Rétablir une suggestion</button>
        </div>
        <output aria-label="Suggestions visibles">{missing()}</output>
      </section>
    );
  },
} satisfies Meta<typeof ArtistDiscographySection>;
export default meta;
type Story = StoryObj<typeof meta>;

export const HideSuggestions: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const hide = () => canvas.queryByRole("button", { name: "Masquer toutes les suggestions" });
    const count = canvasElement.querySelector<HTMLElement>('[role="status"]')!;
    expect(hide()).toBeEnabled();
    expect(hide()!.compareDocumentPosition(count) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const bounds = canvasElement.getBoundingClientRect();
    for (const control of [hide()!, count]) {
      expect(control.getBoundingClientRect().left).toBeGreaterThanOrEqual(bounds.left);
      expect(control.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right);
    }
    if (bounds.width > 700) {
      expect(hide()!.getBoundingClientRect().right).toBeLessThan(
        count.getBoundingClientRect().left,
      );
      expect(
        Math.abs(hide()!.getBoundingClientRect().top - count.getBoundingClientRect().top),
      ).toBeLessThan(4);
    }
    await userEvent.click(hide()!);
    expect(hide()).toBeDisabled();
    expect(hide()).toHaveAttribute("aria-busy", "true");
    await userEvent.click(canvas.getByRole("button", { name: "Terminer le masquage simulé" }));
    expect(hide()).toBeNull();
    expect(canvas.getByLabelText("Suggestions visibles")).toHaveTextContent("0");
    for (let restored = 1; restored <= 4; restored++) {
      await userEvent.click(canvas.getByRole("button", { name: "Rétablir une suggestion" }));
      if (restored <= 3) expect(hide()).toBeNull();
      else expect(hide()).toBeEnabled();
    }
    canvasElement.dataset.missingBatchChecked = "passed";
  },
};
export const ThreeSuggestions: Story = {
  args: { missingCount: 3 },
  play: ({ canvasElement }) => {
    expect(
      within(canvasElement).queryByRole("button", { name: "Masquer toutes les suggestions" }),
    ).toBeNull();
    canvasElement.dataset.missingThresholdChecked = "passed";
  },
};
export const Empty: Story = {
  args: { hasEditions: false, count: 0, missingCount: 0 },
  play: ({ canvasElement }) => {
    expect(within(canvasElement).queryByRole("heading", { name: "Discographie" })).toBeNull();
    expect(canvasElement.querySelector(".section-heading")).toBeNull();
    expect(canvasElement.querySelector(".album-grid")).toBeNull();
    expect(canvasElement.querySelector(".missing-status")).toBeNull();
    canvasElement.dataset.emptyDiscographyChecked = "passed";
  },
};
export const ReadOnly: Story = {
  args: { canHide: false },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByRole("heading", { name: "Discographie" })).toBeVisible();
    expect(canvas.queryByRole("button", { name: "Masquer toutes les suggestions" })).toBeNull();
    canvasElement.dataset.missingReadOnlyChecked = "passed";
  },
};

/** The whole missing-only section stays unmounted, including artwork/status and hidden rows. */
export const MissingOnly: Story = {
  args: { hasEditions: false, count: 0, missingCount: 3 },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("heading", { name: "Discographie" })).toBeNull();
    expect(canvasElement.querySelector(".section-heading")).toBeNull();
    expect(canvasElement.querySelector(".album-grid")).toBeNull();
    expect(canvasElement.querySelector(".missing-status")).toBeNull();
    expect(canvas.queryByText(/Pochettes chargées/)).toBeNull();
    expect(canvas.queryByText(/Suggestions masquées/)).toBeNull();
    expect(canvas.getByRole("heading", { name: "Concerts" })).toBeVisible();
    canvasElement.dataset.missingOnlyChecked = "passed";
  },
};
export const MissingOnlyWithHide: Story = {
  args: { hasEditions: false, count: 0, missingCount: 4 },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const toggle = canvas.getByRole("button", { name: "Basculer les albums possédés" });
    expect(canvasElement.querySelector(".album-grid")).toBeNull();
    expect(canvasElement.querySelector(".missing-status")).toBeNull();
    expect(canvas.queryByRole("button", { name: "Masquer toutes les suggestions" })).toBeNull();
    await userEvent.click(toggle);
    expect(canvas.getByRole("heading", { name: "Discographie" })).toBeVisible();
    expect(canvasElement.querySelectorAll(".album-card")).toHaveLength(5);
    expect(canvas.getByRole("button", { name: "Masquer toutes les suggestions" })).toBeEnabled();
    expect(canvas.getByText(/Pochettes chargées/)).toBeVisible();
    expect(canvas.getByText(/Suggestions masquées/)).toBeVisible();
    await userEvent.click(toggle);
    expect(canvas.queryByRole("heading", { name: "Discographie" })).toBeNull();
    expect(canvasElement.querySelector(".album-grid")).toBeNull();
    expect(canvasElement.querySelector(".missing-status")).toBeNull();
    expect(canvas.queryByRole("button", { name: "Masquer toutes les suggestions" })).toBeNull();
    expect(canvas.getByRole("heading", { name: "Concerts" })).toBeVisible();
    canvasElement.dataset.missingOnlyHideChecked = "passed";
  },
};

/** Selecting Live must not strand the publication filter outside the hidden studio section. */
export const FilteredWindow: Story = {
  render: (args) => {
    const [live, setLive] = createSignal(true);
    return (
      <section class="page artist-content">
        <ArtistDiscographySection
          {...args}
          hasEditions={!live()}
          filters={
            <ReleaseTypeFilter
              totals={{ album: 1, live: 1 }}
              value={live() ? "live" : "album"}
              onChange={(category) => setLive(category === "live")}
            />
          }
        >
          <p>Evening sessions</p>
        </ArtistDiscographySection>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("heading", { name: "Discographie" })).toBeNull();
    expect(canvas.queryByText("Evening sessions")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Albums (1)" }));
    expect(canvas.getByRole("heading", { name: "Discographie" })).toBeVisible();
    expect(canvas.getByText("Evening sessions")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Live (1)" }));
    expect(canvas.queryByRole("heading", { name: "Discographie" })).toBeNull();
    expect(canvas.queryByText("Evening sessions")).toBeNull();
    canvasElement.dataset.discographyNavigationChecked = "passed";
  },
};

import { createSignal } from "solid-js";
import { IconButton } from "../../../packages/ui/IconButton";
import { expect, userEvent, within } from "storybook/test";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { PodcastEpisodeList } from "../../../src/components/PodcastEpisodeList";
import { DownloadButton } from "../../../src/components/DownloadButton";
import { Icon } from "../../../src/components/Icon";
import { t } from "../../../src/i18n";
const episodes = Array.from({ length: 63 }, (_, i) => ({
  id: String(i),
  title: `Épisode ${i + 1}`,
  url: `https://example.org/episode-${i}.mp3`,
  date: null,
  duration: 1800,
  summary: "Résumé fictif de cet épisode.",
}));
const meta = {
  title: "Media/PodcastEpisodes",
  component: PodcastEpisodeList,
  args: {
    episodes,
    scope: "fictional-owner/feed",
    actions: (row) => (
      <>
        <DownloadButton label={`Download ${row.title}`} onClick={() => true} />
        <IconButton
          class="icon-button quiet"
          label={`Play ${row.title}`}
          icon={<Icon name="play" />}
        />
      </>
    ),
  },
  render: (args) => (
    <div class="podcast-library" style={{ display: "block" }}>
      <section class="podcast-episodes">
        <PodcastEpisodeList {...args} />
      </section>
    </div>
  ),
} satisfies Meta<typeof PodcastEpisodeList>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Paged: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getAllByRole("listitem")).toHaveLength(25);
    const controls = canvas.getByRole("navigation", { name: t("Pagination") });
    const host = canvasElement.querySelector(".podcast-episode-results")!;
    expect(
      host.getBoundingClientRect().bottom - controls.getBoundingClientRect().bottom,
    ).toBeGreaterThanOrEqual(20);
    const first = canvasElement.querySelector(".podcast-episode-actions")!;
    const buttons = first.querySelectorAll("button");
    expect(
      buttons[1]!.getBoundingClientRect().left - buttons[0]!.getBoundingClientRect().right,
    ).toBe(4);
    expect(getComputedStyle(canvasElement.querySelector("li:last-child")!).borderBottomWidth).toBe(
      "0px",
    );
    await userEvent.click(canvas.getByRole("button", { name: t("Suivant") }));
    expect(canvas.getByText("Épisode 26")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: t("Suivant") }));
    expect(canvas.getAllByRole("listitem")).toHaveLength(13);
    expect(canvas.getByRole("button", { name: t("Suivant") })).toBeDisabled();
    canvasElement.dataset.podcastEpisodesChecked = "passed";
  },
};

export const ActionPaint: Story = {
  play: async ({ canvasElement }) => {
    const button = within(canvasElement).getByRole("button", { name: "Play Épisode 1" });
    const probe = document.createElement("span");
    probe.style.color = "var(--border)";
    button.append(probe);
    expect(getComputedStyle(button).borderTopColor).toBe(getComputedStyle(probe).color);
    probe.remove();
    const box = button.getBoundingClientRect(),
      background = getComputedStyle(button).backgroundColor;
    await userEvent.tab();
    button.focus();
    const accent = document.createElement("span");
    accent.style.color = "var(--accent)";
    button.append(accent);
    expect(getComputedStyle(button).borderTopColor).toBe(getComputedStyle(accent).color);
    expect(getComputedStyle(button).color).toBe(getComputedStyle(accent).color);
    accent.remove();
    expect(getComputedStyle(button).backgroundColor).toBe(background);
    expect(button.getBoundingClientRect().width).toBe(box.width);
    canvasElement.dataset.podcastActionPaintChecked = "passed";
  },
};

export const CompletionStates: Story = {
  args: { episodes: episodes.slice(0, 3), listened: (row) => row.id === "0" },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByText("Écouté")).toBeVisible();
    expect(c.getAllByText("Non écouté")).toHaveLength(2);
    for (const row of canvasElement.querySelectorAll(".podcast-episode-text")) {
      const box = row.getBoundingClientRect(),
        status = row.querySelector(".podcast-episode-status")!.getBoundingClientRect();
      expect(status.left).toBeGreaterThanOrEqual(box.left);
      expect(status.right).toBeLessThanOrEqual(box.right + 1);
    }
    canvasElement.dataset.completionChecked = "passed";
  },
};

export const ManualCompletion: Story = {
  render: (args) => {
    const [done, setDone] = createSignal(false);
    return (
      <PodcastEpisodeList
        {...args}
        episodes={[{ ...episodes[0]!, date: "2026-11-20T10:00:00Z" }]}
        listened={() => done()}
        onListened={(_row, value) => setDone(value)}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      button = c.getByRole("button", { name: "Marquer Épisode 1 comme écouté" });
    expect(within(button).getByText("Non écouté", { exact: true })).toBeVisible();
    const box = button.getBoundingClientRect(),
      svg = button.querySelector("svg")!.getBoundingClientRect();
    expect(Math.abs((box.top + box.bottom - svg.top - svg.bottom) / 2)).toBeLessThan(1);
    const facts = button.closest(".podcast-episode-text")!.querySelector("small")!,
      factsBox = facts.getBoundingClientRect();
    expect(facts).toHaveTextContent("20/11/2026 · 30:00");
    const text = button.closest(".podcast-episode-text")!,
      title = text.querySelector("strong")!.getBoundingClientRect(),
      meta = text.querySelector(".podcast-episode-meta")!.getBoundingClientRect(),
      summary = text.querySelector("p")!.getBoundingClientRect();
    expect(meta.top - title.bottom).toBeGreaterThanOrEqual(12);
    expect(Math.abs(meta.top - title.bottom - (summary.top - meta.bottom))).toBeLessThan(1);
    expect(factsBox.left - box.right).toBeGreaterThanOrEqual(12);
    expect(Math.abs((box.top + box.bottom - factsBox.top - factsBox.bottom) / 2)).toBeLessThan(1);
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(c.getByText("Écouté", { exact: true })).toBeVisible();
    await userEvent.click(button);
    expect(button).toHaveAttribute("aria-pressed", "false");
    expect(c.getByText("Non écouté", { exact: true })).toBeVisible();
    canvasElement.dataset.manualCompletionChecked = "passed";
  },
};

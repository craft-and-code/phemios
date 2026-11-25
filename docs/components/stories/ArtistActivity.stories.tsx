import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { ArtistActivityView } from "../../../src/components/ArtistActivityView";
import { ArtistFactsCard } from "../../../src/components/ArtistFactsCard";
import { t } from "../../../src/i18n";
const meta = {
  title: "Catalog/ArtistActivity",
  component: ArtistActivityView,
  args: {
    activity: {
      active: true,
      kind: "Group",
      sourceId: "11111111-1111-4111-8111-111111111111",
      fetchedAt: 1_700_000_000,
    },
  },
  render: (args) => (
    <header class="artist-hero">
      <div>
        <p class="eyebrow">{t("ARTISTE")}</p>
        <h1>Les horizons</h1>
        <p>
          Rock · France
          <ArtistActivityView {...args} />
        </p>
      </div>
    </header>
  ),
} satisfies Meta<typeof ArtistActivityView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Active: Story = {
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByText(t("Actif"), { exact: true })).toBeVisible();
    expect(within(canvasElement).getByRole("link", { name: "MusicBrainz" })).toBeVisible();
    canvasElement.dataset.artistActivityChecked = "passed";
  },
};
export const Inactive: Story = {
  args: { activity: { ...meta.args.activity, active: false } },
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByText(t("Inactif"), { exact: true })).toBeVisible();
    canvasElement.dataset.artistActivityChecked = "passed";
  },
};
export const Unknown: Story = {
  args: { activity: { ...meta.args.activity, active: null } },
  play: async ({ canvasElement }) => {
    expect(within(canvasElement).getByText(t("Activité inconnue"), { exact: true })).toBeVisible();
    expect(canvasElement.querySelector(".artist-activity-active")).toBeNull();
    canvasElement.dataset.artistActivityChecked = "passed";
  },
};
export const Person: Story = {
  args: { activity: { ...meta.args.activity, kind: "Person", active: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText(t("Décédé"), { exact: true })).toBeVisible();
    const source = canvas.getByRole("link", { name: "MusicBrainz" });
    expect(source).toHaveAttribute(
      "href",
      "https://musicbrainz.org/artist/11111111-1111-4111-8111-111111111111",
    );
    expect(source).toHaveAttribute("target", "_blank");
    expect(source).toHaveAttribute("rel", "noreferrer");
    canvasElement.dataset.artistActivityChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Active,
  decorators: [
    (Story) => (
      <div style={{ width: "320px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const MissingSource: Story = {
  args: { activity: { ...meta.args.activity, sourceId: null } },
  play: ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText(t("selon MusicBrainz"))).toBeVisible();
    expect(canvas.queryByRole("link")).toBeNull();
    canvasElement.dataset.artistActivityChecked = "passed";
  },
};
export const InvalidSource: Story = {
  ...MissingSource,
  args: { activity: { ...meta.args.activity, sourceId: "https://example.invalid/artist" } },
};
export const PersonCard: Story = {
  ...Person,
  render: (args) => <ArtistFactsCard activity={args.activity} country={null} />,
};
export const PersonCardNarrow: Story = {
  ...PersonCard,
  decorators: Narrow.decorators ?? [],
};

export const Website: Story = {
  ...PersonCard,
  args: { activity: { ...meta.args.activity, homepage: "https://horizons.example" } },
  play: async ({ canvasElement }) => {
    const link = within(canvasElement).getByRole("link", { name: "horizons.example" });
    link.addEventListener("click", (event) => event.preventDefault());
    const before = link.getBoundingClientRect();
    const resting = getComputedStyle(link).color;
    const text = getComputedStyle(link.parentElement!).color;
    expect(resting).not.toBe(text);
    await userEvent.tab();
    await userEvent.tab();
    expect(link).toHaveFocus();
    expect(link.matches(":focus-visible")).toBe(true);
    await waitFor(() => expect(getComputedStyle(link).color).toBe(text));
    expect(link.getBoundingClientRect().width).toBe(before.width);
    canvasElement.dataset.artistWebsiteChecked = "passed";
  },
};

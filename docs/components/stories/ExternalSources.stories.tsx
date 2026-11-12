import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within, userEvent } from "storybook/test";
import { createSignal } from "solid-js";
import { EnrichmentOptionsView } from "../../../src/components/EnrichmentOptionsView";
import { t } from "../../../src/i18n";
const meta = {
  title: "Settings/ExternalSources",
  component: EnrichmentOptionsView,
  args: {
    values: {
      summaries: true,
      discography: true,
      credits: false,
      covers: true,
      portraits: false,
      identify: false,
      fanart: false,
      lyrics: true,
      discogs: false,
    },
    onChange: () => {},
  },
  render: (args) => {
    const [values, setValues] = createSignal(args.values);
    return (
      <div class="settings-card settings-services">
        <h2>{t("Sources externes")}</h2>
        <EnrichmentOptionsView
          values={values()}
          onChange={(key, value) => setValues({ ...values(), [key]: value })}
        />
      </div>
    );
  },
} satisfies Meta<typeof EnrichmentOptionsView>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Layout: Story = {
  play: async ({ canvasElement }) => {
    const rows = [
      ...canvasElement.querySelectorAll<HTMLElement>(
        ".settings-services .settings-actions > .check",
      ),
    ];
    expect(rows).toHaveLength(Object.keys(meta.args.values).length);
    const last = rows.at(-1)!.getBoundingClientRect();
    const previousRows = rows
      .slice(0, -1)
      .map((el) => el.getBoundingClientRect())
      .filter((rect) => rect.bottom <= last.top);
    if (previousRows.length)
      expect(last.top - Math.max(...previousRows.map((rect) => rect.bottom))).toBeLessThanOrEqual(
        16,
      );
    const checkbox = within(canvasElement).getByRole("checkbox", {
      name: t("Discogs · biographies des labels"),
    });
    expect(checkbox).not.toBeChecked();
    await userEvent.click(checkbox);
    expect(checkbox).toBeChecked();
    canvasElement.dataset.externalSourcesChecked = "passed";
  },
};
export const Narrow: Story = {
  ...Layout,
  decorators: [
    (Story) => (
      <div style={{ width: "360px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

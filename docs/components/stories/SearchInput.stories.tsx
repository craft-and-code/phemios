import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { SearchInput } from "../../../src/components/SearchField";
const meta = {
  title: "Controls/SearchInput",
  component: SearchInput,
  args: {
    "aria-label": "Filtre fictif",
    autocomplete: "on",
    spellcheck: true,
    placeholder: "Rechercher",
  },
} satisfies Meta<typeof SearchInput>;
export default meta;
type Story = StoryObj<typeof meta>;
export const NativeCompletionDisabled: Story = {
  play: ({ canvasElement }) => {
    const field = within(canvasElement).getByRole("searchbox");
    expect(field).toHaveAttribute("autocomplete", "off");
    expect(field).toHaveAttribute("autocorrect", "off");
    expect(field).toHaveAttribute("autocapitalize", "none");
    expect(field).toHaveAttribute("spellcheck", "false");
    canvasElement.dataset.searchCompletionChecked = "passed";
  },
};

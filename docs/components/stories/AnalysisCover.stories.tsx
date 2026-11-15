import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, within } from "storybook/test";
import { AnalysisCover } from "../../../src/components/AnalysisCover";

const image =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+XvkQAAAAASUVORK5CYII=";
const meta = {
  title: "Library/AnalysisCover",
  component: AnalysisCover,
  args: { reference: "release:fixture", title: "Album fictif sans image" },
  render: (props) => (
    <div style={{ width: "390px", "max-width": "100%" }}>
      <div class="analysis-table-wrap">
        <table class="analysis-table">
          <tbody>
            <tr class="coverage-row">
              <td>
                <div class="coverage-album">
                  <AnalysisCover {...props} />
                  <div class="coverage-title">{props.title}</div>
                </div>
              </td>
            </tr>
            <tr class="coverage-row">
              <td>
                <div class="coverage-album">
                  <AnalysisCover
                    reference="release:example"
                    title="Album fictif avec image"
                    image={image}
                  />
                  <div class="coverage-title">Album fictif avec image</div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  ),
} satisfies Meta<typeof AnalysisCover>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Placeholder: Story = {
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement);
    const frame = screen.getByRole("link", { name: "Album fictif sans image" });
    const loaded = screen.getByRole("link", { name: "Album fictif avec image" });
    const square = frame.firstElementChild!;
    const rect = square.getBoundingClientRect();
    const icon = square.querySelector("svg")!.getBoundingClientRect();
    const ready = loaded.querySelector("img")!;
    await expect(rect.width).toBe(48);
    await expect(rect.height).toBe(48);
    await expect(Math.abs((rect.left + rect.right - icon.left - icon.right) / 2)).toBeLessThan(1);
    await expect(Math.abs((rect.top + rect.bottom - icon.top - icon.bottom) / 2)).toBeLessThan(1);
    await expect(getComputedStyle(square).backgroundColor).toBe(
      getComputedStyle(ready.parentElement!).backgroundColor,
    );
    await expect(getComputedStyle(square).backgroundImage).toBe("none");
    await expect(getComputedStyle(square, "::after").display).toBe("none");
    await expect(loaded.firstElementChild?.getBoundingClientRect().width).toBe(rect.width);
    canvasElement.dataset.analysisCoverChecked = "passed";
  },
};

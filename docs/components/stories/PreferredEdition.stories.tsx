import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, fireEvent, userEvent, waitFor, within } from "storybook/test";
import { PreferredEditionView } from "../../../src/components/PreferredEditionView";
import { ActionButton } from "../../../src/components/ActionButton";
import { EditionComparisonDialog } from "../../../src/components/EditionComparisonDialog";
import { Icon } from "../../../src/components/Icon";
const options = [
  { value: "", label: "Utiliser l’édition ouverte" },
  { value: "original", label: "Horizons · 1991 · CD · HC-102" },
  { value: "remaster", label: "Horizons · 2024 · Remaster · FLAC 24 bits / 96 kHz" },
];
const meta = { title: "Catalog/PreferredEdition", parameters: { layout: "padded" } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Album: Story = {
  render: () => {
    const [value, setValue] = createSignal("original");
    return (
      <article class="page album-page">
        <div class="album-hero">
          <div class="detail-hero-text">
            <h1>Horizons</h1>
            <PreferredEditionView value={value()} options={options} onChange={setValue} />
            <output data-choice>{value()}</output>
          </div>
        </div>
      </article>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      choose = canvas.getByRole("combobox", { name: "Édition à lire par défaut" });
    expect(choose).toHaveTextContent(options[1]!.label);
    await userEvent.click(choose);
    await userEvent.click(within(document.body).getByRole("option", { name: options[2]!.label }));
    expect(canvasElement.querySelector("[data-choice]")).toHaveTextContent("remaster");
    const bounds = canvasElement.querySelector(".preferred-edition")!.getBoundingClientRect(),
      button = choose.getBoundingClientRect(),
      helper = canvasElement.querySelector(".preferred-edition > small")!.getBoundingClientRect();
    expect(button.left).toBeGreaterThanOrEqual(bounds.left);
    expect(button.right).toBeLessThanOrEqual(bounds.right);
    expect(helper.top).toBeGreaterThanOrEqual(button.bottom + 3);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.preferredEditionChecked = "passed";
  },
};
export const Pending: Story = {
  render: () => (
    <PreferredEditionView
      value="original"
      options={options}
      disabled
      onChange={() => {
        throw Error("disabled selection");
      }}
    />
  ),
  play: ({ canvasElement }) => {
    expect(within(canvasElement).getByRole("combobox")).toBeDisabled();
  },
};

export const Conflict: Story = {
  render: () => {
    const [conflict, setConflict] = createSignal(true),
      [value, setValue] = createSignal("");
    return (
      <PreferredEditionView
        value={value()}
        conflict={conflict()}
        options={options}
        onChange={(next) => {
          setValue(next);
          setConflict(false);
        }}
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement),
      choose = canvas.getByRole("combobox");
    expect(canvas.getByRole("status")).toHaveTextContent("Plusieurs éditions sont préférées.");
    expect(choose).not.toBeDisabled();
    await userEvent.click(choose);
    await userEvent.click(within(document.body).getByRole("option", { name: options[1]!.label }));
    expect(canvas.queryByRole("status")).toBeNull();
    expect(choose).toHaveTextContent(options[1]!.label);
    const bounds = canvasElement.querySelector(".preferred-edition")!.getBoundingClientRect();
    expect(choose.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right);
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.preferredEditionConflictChecked = "passed";
  },
};

export const Comparison: Story = {
  render: () => {
    const [open, setOpen] = createSignal(false);
    const [preferred, setPreferred] = createSignal("");
    const choices = [
      ...options.slice(1),
      {
        value: "live",
        label: "Horizons · Édition anniversaire · une référence particulièrement longue",
      },
    ];
    const [right, setRight] = createSignal("remaster");
    const first = {
      reference: "original",
      title: "Horizons",
      date: "1991",
      media: "CD",
      catalog_number: "HC-102",
    };
    const other = () => ({
      reference: right(),
      title: "Horizons",
      date: "2024",
      media: "Édition anniversaire",
      catalog_number: "24-96",
    });
    const track = (title: string, position: number) => ({
      title,
      album_position: position,
      track_no: position,
      disc_no: 1,
      duration_ms: 192000,
    });
    const summary = (reference: string, total: number) => ({
      reference,
      current: 1,
      total,
      loudness_lufs: -17.4,
      true_peak_dbtp: -1.2,
      formats: [
        { container: "flac", codec: "flac", sample_rate: 44100, bit_depth: 16, channels: 2 },
      ],
    });
    return (
      <article class="page album-page">
        <div class="album-hero">
          <div class="detail-hero-text">
            <h1>Horizons</h1>
            <PreferredEditionView
              value={preferred()}
              options={[options[0]!, ...choices]}
              onChange={setPreferred}
              comparison={
                <ActionButton
                  type="button"
                  icon="edition-compare"
                  onClick={(e) => {
                    e.currentTarget.focus();
                    setOpen(true);
                  }}
                >
                  Comparer les éditions
                </ActionButton>
              }
            />
            <Show when={open()}>
              <EditionComparisonDialog
                selected={[first, other()]}
                options={choices}
                preferred={preferred()}
                disabled={false}
                error=""
                loading={false}
                result={{
                  editions: [summary(first.reference, 1), summary(right(), 2)],
                  rows: [
                    [track("À l’horizon", 1), track("À l’horizon", 1)],
                    [null, track("Piste bonus", 2)],
                  ],
                }}
                artwork={() => (
                  <span class="edition-cover-fallback">
                    <Icon name="disc" />
                  </span>
                )}
                eac={() => "Aucun résultat EAC disponible"}
                onSelect={(side, value) => {
                  if (side === 1) setRight(value);
                }}
                onPrefer={setPreferred}
                onRetry={() => {}}
                onClose={() => setOpen(false)}
              />
            </Show>
          </div>
        </div>
      </article>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const open = canvas.getByRole("button", { name: "Comparer les éditions" });
    await userEvent.click(open);
    const dialog = await within(document.body).findByRole("dialog", {
      name: "Comparer les éditions",
    });
    const view = within(dialog);
    expect(view.getByRole("button", { name: "Fermer" })).toHaveFocus();
    const second = view.getByRole("combobox", { name: "Seconde édition" });
    await userEvent.click(second);
    expect(view.queryByRole("option", { name: options[1]!.label })).toBeNull();
    await userEvent.click(
      view.getByRole("option", { name: /une référence particulièrement longue/ }),
    );
    expect(second).toHaveTextContent("Édition anniversaire");
    expect(view.getByText("Piste bonus")).toBeInTheDocument();
    expect(view.getByText("Aucune piste alignée")).toBeInTheDocument();
    const card = within(view.getByRole("region", { name: "Seconde édition" }));
    await userEvent.click(card.getByRole("button", { name: "Choisir par défaut" }));
    expect(card.getByRole("button", { name: "Édition préférée" })).toBeDisabled();
    const cards = [...dialog.querySelectorAll(".edition-comparison-card")].map((el) =>
      el.getBoundingClientRect(),
    );
    expect(Math.abs(cards[0]!.top - cards[1]!.top)).toBeLessThan(1);
    expect(dialog.scrollWidth).toBeLessThanOrEqual(dialog.clientWidth + 1);
    // userEvent does not generate the browser's native Escape-to-cancel action.
    await fireEvent(dialog, new Event("cancel", { cancelable: true }));
    await waitFor(() =>
      expect(
        within(document.body).queryByRole("dialog", { name: "Comparer les éditions" }),
      ).toBeNull(),
    );
    await waitFor(() => expect(open).toHaveFocus());
    expect(canvas.getByRole("combobox", { name: "Édition à lire par défaut" })).toHaveTextContent(
      "Édition anniversaire",
    );
    await userEvent.click(open);
    canvasElement.dataset.editionComparisonChecked = "passed";
  },
};

import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { MissingLabelLogosView } from "../../../src/components/MissingLabelLogosView";

const meta = { title: "Library/MissingLabelLogos" } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const SearchAndImport: Story = {
  render: () => {
    const [active, setActive] = createSignal<string>();
    const [imported, setImported] = createSignal("");
    return (
      <section class="page doctor-report">
        <MissingLabelLogosView
          page={{
            offset: 0,
            limit: 50,
            total: 2,
            max_import_bytes: 1048576,
            import_supported: true,
            items: [
              { name: "Example Records", reference: "label:example", searchable: true },
              { name: "Independent Music", reference: "label:independent", searchable: false },
            ],
          }}
          loading={false}
          writable
          active={active()}
          error=""
          message={imported()}
          discogs={
            imported() === "Search finished"
              ? { reference: "label:example", url: "https://www.discogs.com/label/33088" }
              : undefined
          }
          onPage={() => undefined}
          onSearch={(row) => setActive(row.reference)}
          onImport={(row, file) => setImported(`${row.name} · ${file.name}`)}
        />
        <button
          type="button"
          onClick={() => {
            setActive(undefined);
            setImported("Search finished");
          }}
        >
          End search
        </button>
      </section>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole("button", { name: "Rechercher un logo" }));
    expect(canvas.getByRole("button", { name: "Rechercher un logo" })).toBeDisabled();
    expect(canvas.getByText("Opération en cours…")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "End search" }));
    const fallback = canvas.getByRole("link", { name: "Consulter le label sur Discogs" });
    expect(fallback).toHaveAttribute("href", "https://www.discogs.com/label/33088");
    expect(fallback.closest("li")).toContainElement(
      canvas.getByRole("link", { name: "Example Records" }),
    );
    const row = within(canvas.getByRole("link", { name: "Independent Music" }).closest("li")!);
    expect(row.queryByRole("link", { name: "Consulter le label sur Discogs" })).toBeNull();
    expect(row.queryByRole("button", { name: "Rechercher un logo" })).toBeNull();
    const trigger = row.getByRole("button", { name: "Importer une image" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const input = row.getByLabelText("Fichier PNG ou JPEG") as HTMLInputElement;
    expect(input).toHaveAttribute("accept", "image/png,image/jpeg");
    expect(input).toBeRequired();
    const submit = row.getByRole("button", { name: /^Importer$/ });
    const field = input.getBoundingClientRect();
    const button = submit.getBoundingClientRect();
    const line = row.getByRole("link").closest("li")!.getBoundingClientRect();
    expect(field.left).toBeCloseTo(line.left);
    expect(button.right).toBeCloseTo(line.right);
    expect(field.height).toBeCloseTo(button.height);
    const inputStyle = getComputedStyle(input);
    const chooserStyle = getComputedStyle(input, "::file-selector-button");
    const insetStart = parseFloat(inputStyle.borderTopWidth) + parseFloat(inputStyle.paddingTop);
    const insetEnd =
      parseFloat(inputStyle.borderBottomWidth) + parseFloat(inputStyle.paddingBottom);
    expect(insetStart).toBeCloseTo(insetEnd);
    expect(parseFloat(chooserStyle.height)).toBeCloseTo(field.height - insetStart - insetEnd);
    if (line.width >= 400) {
      expect(field.right).toBeLessThan(button.left);
      expect(field.top + field.height / 2).toBeCloseTo(button.top + button.height / 2);
    } else {
      expect(button.top).toBeGreaterThanOrEqual(field.bottom);
    }
    await userEvent.click(submit);
    expect(canvas.queryByText(/Independent Music ·/)).toBeNull();
    const chosen = new DataTransfer();
    chosen.items.add(new File(["fixture"], "label.png", { type: "image/png" }));
    input.files = chosen.files;
    await userEvent.click(row.getByRole("button", { name: /^Importer$/ }));
    expect(canvas.getByText("Independent Music · label.png")).toBeVisible();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.labelLogosChecked = "passed";
  },
};

export const Narrow: Story = {
  ...SearchAndImport,
  decorators: [
    (Story) => (
      <div style={{ width: "356px", "max-width": "100%" }}>
        <Story />
      </div>
    ),
  ],
};

export const EngineUpdate: Story = {
  render: () => (
    <section class="page doctor-report">
      <MissingLabelLogosView
        loading={false}
        unavailable
        writable={false}
        error=""
        message=""
        onPage={() => undefined}
        onSearch={() => undefined}
        onImport={() => undefined}
      />
    </section>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const report = canvas.getByRole("region", { name: "Labels sans logo" });
    expect(within(report).getByText(/Mettez à jour puis redémarrez Aède/)).toBeVisible();
    expect(within(report).queryByText("Tous les labels ont un logo.")).toBeNull();
    expect(within(report).queryByRole("button", { name: "Rechercher un logo" })).toBeNull();
    expect(report.getBoundingClientRect().right).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.labelLogosChecked = "passed";
  },
};

export const TemporaryDiscogsPreview: Story = {
  render: () => {
    const [preview, setPreview] = createSignal(false);
    const label = { name: "Example Records", reference: "label:example", searchable: true };
    return (
      <MissingLabelLogosView
        loading={false}
        writable
        error=""
        message=""
        page={{
          offset: 0,
          limit: 50,
          total: 1,
          items: [label],
          max_import_bytes: 1048576,
          import_supported: true,
        }}
        onPage={() => {}}
        onSearch={() => setPreview(true)}
        onImport={() => {}}
        preview={() =>
          preview()
            ? {
                source: "https://www.discogs.com/label/33088",
                url: "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='64' height='28'%3E%3Crect width='64' height='28' fill='%23395d5f'/%3E%3C/svg%3E",
              }
            : undefined
        }
      />
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.queryByRole("link", { name: "Data provided by Discogs." })).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Rechercher un logo" }));
    const logo = canvas.getByRole("img", { name: "Logo de Example Records" });
    const credit = canvas.getByRole("link", { name: "Data provided by Discogs." });
    expect(logo).toBeVisible();
    expect(credit).toHaveAttribute("href", "https://www.discogs.com/label/33088");
    expect(logo.closest("li")).toBe(credit.closest("li"));
    canvasElement.dataset.discogsPreviewChecked = "passed";
  },
};

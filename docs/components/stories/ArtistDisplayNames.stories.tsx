import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { Button } from "../../../packages/ui";
import { ArtistDisplayNamesForm } from "../../../src/components/ArtistDisplayNamesForm";
import { ArtistMetadataSection } from "../../../src/components/ArtistMetadataSection";

export default { title: "Catalog/ArtistDisplayNames" } satisfies Meta;

export const Editor: StoryObj<{ width: number }> = {
  args: { width: 520 },
  render: (args) => {
    const [editing, setEditing] = createSignal(false);
    const [sort, setSort] = createSignal("Martin, Camille");
    const [aliases, setAliases] = createSignal("Camille M.");
    return (
      <details
        class="catalogue-relation catalogue-evidence"
        style={{ width: `${args.width}px`, "max-width": "100%" }}
      >
        <summary>Noms de l’artiste</summary>
        <Show
          when={editing()}
          fallback={<Button onClick={() => setEditing(true)}>Modifier les noms</Button>}
        >
          <ArtistDisplayNamesForm
            sort={sort()}
            aliases={aliases()}
            busy={false}
            onSort={setSort}
            onAliases={setAliases}
            onSave={(event) => event.preventDefault()}
            onCancel={() => setEditing(false)}
          />
        </Show>
      </details>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Noms de l’artiste"));
    await userEvent.click(canvas.getByRole("button", { name: "Modifier les noms" }));
    const aliases = canvas.getByRole("textbox", { name: "Alias · un par ligne" });
    const save = canvas.getByRole("button", { name: "Enregistrer" });
    const cancel = canvas.getByRole("button", { name: "Annuler" });
    const field = aliases.getBoundingClientRect();
    const first = save.getBoundingClientRect();
    const second = cancel.getBoundingClientRect();
    expect(first.left).toBeCloseTo(field.left, 0);
    expect(first.top - field.bottom).toBeGreaterThanOrEqual(8);
    expect(first.height).toBe(second.height);
    expect(first.top).toBe(second.top);
    expect(second.left - first.right).toBeGreaterThanOrEqual(8);
    await userEvent.click(cancel);
    expect(save).not.toBeInTheDocument();
    canvasElement.dataset.artistNamesChecked = "passed";
  },
};

export const MetadataFooter: StoryObj = {
  render: () => {
    const [names, setNames] = createSignal(false);
    const [provenance, setProvenance] = createSignal(false);
    return (
      <div class="page artist-content">
        <Button onClick={() => setNames(!names())}>Basculer les noms</Button>{" "}
        <Button onClick={() => setProvenance(!provenance())}>Basculer la provenance</Button>
        <ArtistMetadataSection hasNames={names()} hasProvenance={provenance()}>
          <Show when={names()}>
            <details class="catalogue-relation catalogue-evidence">
              <summary>Noms de l’artiste</summary>
              <p>Martin, Camille</p>
            </details>
          </Show>
          <Show when={provenance()}>
            <details class="catalogue-relation catalogue-evidence">
              <summary>Provenance de l’enrichissement</summary>
              <p>MusicBrainz</p>
            </details>
          </Show>
        </ArtistMetadataSection>
      </div>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const heading = () => canvas.queryByRole("heading", { name: "Métadonnées de l’artiste" });
    const names = canvas.getByRole("button", { name: "Basculer les noms" });
    const provenance = canvas.getByRole("button", { name: "Basculer la provenance" });
    expect(heading()).toBeNull();
    await userEvent.click(provenance);
    expect(heading()).toBeVisible();
    expect(canvas.queryByText("Noms de l’artiste")).toBeNull();
    await userEvent.click(names);
    expect(heading()?.parentElement?.querySelectorAll("details:not([open])")).toHaveLength(2);
    await userEvent.click(canvas.getByText("Noms de l’artiste"));
    expect(canvas.getByText("Martin, Camille")).toBeVisible();
    await userEvent.click(provenance);
    expect(heading()).toBeVisible();
    expect(canvas.getByText("Martin, Camille")).toBeVisible();
    await userEvent.click(names);
    expect(heading()).toBeNull();
    canvasElement.dataset.artistMetadataChecked = "passed";
  },
};

export const MinimumHeight: StoryObj<{ width: number }> = {
  ...Editor,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Noms de l’artiste"));
    await userEvent.click(canvas.getByRole("button", { name: "Modifier les noms" }));
    const field = canvasElement.querySelector("textarea")!;
    const width = field.getBoundingClientRect().width;
    field.style.height = "0px";
    const style = getComputedStyle(field);
    const line = Number.parseFloat(style.lineHeight) || Number.parseFloat(style.fontSize) * 1.2;
    const frame = [
      style.paddingTop,
      style.paddingBottom,
      style.borderTopWidth,
      style.borderBottomWidth,
    ].reduce((sum, value) => sum + Number.parseFloat(value), 0);
    const height = field.getBoundingClientRect().height;
    expect(style.resize).toBe("vertical");
    expect(height).toBeGreaterThanOrEqual(line + frame - 1);
    expect(height).toBeLessThanOrEqual(line + frame + 1);
    expect(field.getBoundingClientRect().width).toBe(width);
    canvasElement.dataset.textareaMinimumChecked = "passed";
  },
};

import { createSignal, Show } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { Button } from "../../../packages/ui";
import { ArtistDisplayNamesForm } from "../../../src/components/ArtistDisplayNamesForm";
import { ArtistMetadataSection } from "../../../src/components/ArtistMetadataSection";
import {
  ArtistEditionContributions,
  ArtistRelationsView,
} from "../../../src/components/CatalogueRelations";
import { ArtistOverview } from "../../../src/components/ArtistOverview";
import { CatalogueDisclosure } from "../../../src/components/CatalogueDisclosure";

export default { title: "Catalog/ArtistDisplayNames" } satisfies Meta;

export const Editor: StoryObj<{ width: number }> = {
  args: { width: 520 },
  render: (args) => {
    const [editing, setEditing] = createSignal(false);
    const [sort, setSort] = createSignal("Martin, Camille");
    const [aliases, setAliases] = createSignal("Camille M.");
    return (
      <CatalogueDisclosure
        class="catalogue-evidence"
        heading="Noms de l’artiste"
        style={{ width: `${args.width}px`, "max-width": "100%" }}
      >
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
      </CatalogueDisclosure>
    );
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByText("Noms de l’artiste"));
    await userEvent.click(canvas.getByRole("button", { name: "Modifier les noms" }));
    const aliases = canvas.getByRole("textbox", { name: "Alias · un par ligne" });
    const save = canvas.getByRole("button", { name: "Enregistrer" });
    const cancel = canvas.getByRole("button", { name: "Annuler" });
    expect(getComputedStyle(aliases).cursor).toBe("auto");
    expect(getComputedStyle(aliases).resize).toBe("vertical");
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

export const MetadataFooter: StoryObj<{ showFacts: boolean }> = {
  args: { showFacts: true },
  decorators: [
    (Story) => (
      <div class="artist-overview-wide">
        <Story />
      </div>
    ),
  ],
  render: (args) => {
    const [names, setNames] = createSignal(false);
    const [provenance, setProvenance] = createSignal(false);
    const [provenanceOpen, setProvenanceOpen] = createSignal(false);
    return (
      <div class="page artist-content">
        <ArtistOverview
          country={null}
          activity={
            args.showFacts
              ? {
                  active: true,
                  kind: "Group",
                  sourceId: null,
                  fetchedAt: 1700000000,
                }
              : undefined
          }
        >
          <ArtistRelationsView
            relations={{
              credit_contributions: {
                tracks: { items: [{ reference: "track:fixture", title: "Horizons" }], total: 1 },
                editions: {
                  items: [{ reference: "release:fixture", title: "Horizons" }],
                  total: 1,
                },
              },
            }}
          />
        </ArtistOverview>
        <Button onClick={() => setNames(!names())}>Basculer les noms</Button>{" "}
        <Button onClick={() => setProvenance(!provenance())}>Basculer la provenance</Button>
        <ArtistMetadataSection hasNames={names()} hasProvenance={provenance()}>
          <Show when={names()}>
            <CatalogueDisclosure class="catalogue-evidence" heading="Noms de l’artiste">
              <p>Martin, Camille</p>
            </CatalogueDisclosure>
          </Show>
          <Show when={provenance()}>
            <CatalogueDisclosure
              class="catalogue-evidence"
              heading="Provenance de l’enrichissement"
              onToggle={(event) => setProvenanceOpen(event.currentTarget.open)}
            >
              <Show when={provenanceOpen()}>
                <p>MusicBrainz</p>
              </Show>
            </CatalogueDisclosure>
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
    const referencePanels = canvasElement.querySelectorAll(".artist-introduction-main details");
    const footerPanels = heading()!.parentElement!.querySelectorAll("details");
    const referenceGap =
      referencePanels[1]!.getBoundingClientRect().top -
      referencePanels[0]!.getBoundingClientRect().bottom;
    const footerGap =
      footerPanels[1]!.getBoundingClientRect().top -
      footerPanels[0]!.getBoundingClientRect().bottom;
    expect(footerGap).toBeCloseTo(referenceGap, 1);
    const reference = referencePanels[0]!;
    for (const panel of footerPanels) {
      const actual = getComputedStyle(panel),
        expected = getComputedStyle(reference);
      for (const property of [
        "background-color",
        "backdrop-filter",
        "border-radius",
        "padding-block-start",
        "padding-block-end",
        "padding-inline-start",
        "padding-inline-end",
      ])
        expect(actual.getPropertyValue(property)).toBe(expected.getPropertyValue(property));
      expect(panel.getBoundingClientRect().width).toBeCloseTo(
        reference.getBoundingClientRect().width,
        0,
      );
      const summary = panel.querySelector("summary")!;
      const referenceSummary = reference.querySelector("summary")!;
      expect(getComputedStyle(summary).paddingInlineStart).toBe(
        getComputedStyle(referenceSummary).paddingInlineStart,
      );
      expect(getComputedStyle(summary).fontSize).toBe(getComputedStyle(referenceSummary).fontSize);
      expect(getComputedStyle(summary, "::before").width).toBe(
        getComputedStyle(referenceSummary, "::before").width,
      );
    }
    await userEvent.click(canvas.getByText("Noms de l’artiste"));
    expect(canvas.getByText("Martin, Camille")).toBeVisible();
    await userEvent.click(canvas.getByText("Provenance de l’enrichissement"));
    await waitFor(() => expect(canvas.getByText("MusicBrainz")).toBeVisible());
    expect(heading()!.parentElement!.querySelectorAll("details[open]")).toHaveLength(2);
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

export const MetadataFooterWithoutFacts: StoryObj<{ showFacts: boolean }> = {
  ...MetadataFooter,
  args: { showFacts: false },
};

const contribution = {
  tracks: { items: [], total: 0 },
  editions: {
    items: [{ reference: "release:fixture", title: "Horizons", roles: ["producer"] }],
    total: 1,
  },
};

export const EditionContributionsFooter: StoryObj<{ onlyContributions: boolean }> = {
  args: { onlyContributions: false },
  render: (args) => (
    <div class="page artist-content">
      <ArtistOverview country={null}>
        <ArtistRelationsView relations={{ credit_contributions: contribution }} editions={false} />
      </ArtistOverview>
      <ArtistMetadataSection
        hasNames={!args.onlyContributions}
        hasProvenance={!args.onlyContributions}
        hasContributions
      >
        <Show when={!args.onlyContributions}>
          <CatalogueDisclosure heading="Noms de l’artiste">
            <p>Camille Laurent</p>
          </CatalogueDisclosure>
        </Show>
        <ArtistEditionContributions page={contribution.editions} />
        <Show when={!args.onlyContributions}>
          <CatalogueDisclosure heading="Provenance de l’enrichissement">
            <p>MusicBrainz</p>
          </CatalogueDisclosure>
        </Show>
      </ArtistMetadataSection>
    </div>
  ),
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    const footer = canvas.getByRole("heading", { name: "Métadonnées de l’artiste" }).parentElement!;
    const panels = [...footer.querySelectorAll("details")];
    expect(panels.map((panel) => panel.querySelector("summary")!.textContent)).toEqual(
      args.onlyContributions
        ? ["Contributions aux éditions (1)"]
        : ["Noms de l’artiste", "Contributions aux éditions (1)", "Provenance de l’enrichissement"],
    );
    expect(canvasElement.querySelector(".artist-introduction-main details")).toBeNull();
    for (let index = 1; index < panels.length; index++)
      expect(
        panels[index]!.getBoundingClientRect().top -
          panels[index - 1]!.getBoundingClientRect().bottom,
      ).toBeCloseTo(8, 0);
    await userEvent.click(canvas.getByText("Contributions aux éditions"));
    expect(canvas.getByRole("link", { name: "Horizons" })).toHaveAttribute(
      "href",
      "#/album/release%3Afixture",
    );
    expect(
      panels[args.onlyContributions ? 0 : 1]!.querySelector("li small")?.textContent,
    ).toBeTruthy();
    canvasElement.dataset.editionFooterChecked = "passed";
  },
};

export const EditionContributionsOnly: StoryObj<{ onlyContributions: boolean }> = {
  ...EditionContributionsFooter,
  args: { onlyContributions: true },
};

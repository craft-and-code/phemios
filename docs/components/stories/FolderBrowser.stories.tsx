import "../../../src/views/FoldersPage.css";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { changeLanguage, locale } from "../../../src/i18n";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { Button } from "../../../packages/ui/Button";
import { FolderBrowser } from "../../../src/components/FolderBrowser";
import { demoProvider, demoRoots } from "../fixtures/folder-browser";
function Explorer(props: {
  empty?: boolean;
  slow?: boolean;
  narrow?: boolean;
  longNames?: boolean;
}) {
  const [scope, setScope] = createSignal(1),
    [action, setAction] = createSignal("Aucune action demandée"),
    [previewReads, setPreviewReads] = createSignal(0);
  const fixture = demoProvider(props.slow ? 1500 : 30, props.longNames);
  const provider = {
    ...fixture,
    preview: (...args: Parameters<NonNullable<typeof fixture.preview>>) => {
      setPreviewReads((count) => count + 1);
      return fixture.preview!(...args);
    },
  };
  return (
    <div
      style={{ padding: "20px", "max-width": props.narrow ? "460px" : "1600px", margin: "auto" }}
    >
      <h2>Dossiers de la bibliothèque</h2>
      <p style={{ color: "var(--muted)" }}>
        Catalogue fictif · Navigation en lecture seule · Cliquez sur un dossier pour y entrer.
      </p>
      <FolderBrowser
        roots={props.empty ? [] : demoRoots}
        provider={provider}
        scope={scope()}
        onAction={(r) =>
          setAction(`${r.action} : ${r.entries.map((e) => e.name).join(", ") || r.location.name}`)
        }
      />
      <p aria-label="Dernière action">{action()}</p>
      <output data-testid="preview-reads" hidden>
        {previewReads()}
      </output>
      <Button
        onClick={() => {
          setScope((v) => v + 1);
          setAction("Contexte renouvelé");
        }}
      >
        Changer de contexte
      </Button>
    </div>
  );
}
const meta = {
  title: "Library/FolderBrowser",
  component: Explorer,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Explorer>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Library: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("option", { name: /Aurora/ });
    const sidebar = c.getByRole("navigation", { name: "Racines de la bibliothèque" }),
      preview = c.getByLabelText("Aperçu de la sélection");
    const background = (element: Element): string => {
      const color = getComputedStyle(element).backgroundColor;
      return color === "rgba(0, 0, 0, 0)" && element.parentElement
        ? background(element.parentElement)
        : color;
    };
    expect(background(sidebar)).toBe(background(preview));
    for (const pane of [sidebar, preview]) {
      const bounds = pane.getBoundingClientRect();
      expect(bounds.width).toBeGreaterThan(0);
      expect(bounds.height).toBeGreaterThan(0);
    }
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const Language: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const previous = locale();
    try {
      await canvas.findByRole("option", { name: /Aurora/ });
      changeLanguage("en");
      expect(await canvas.findByRole("navigation", { name: "Library roots" })).toBeVisible();
      expect(canvas.getByLabelText("Selection preview")).toBeVisible();
      expect(canvas.getByRole("option", { name: /Aurora/ })).toBeVisible();
      changeLanguage("fr");
      expect(
        await canvas.findByRole("navigation", { name: "Racines de la bibliothèque" }),
      ).toBeVisible();
      expect(canvas.getByLabelText("Aperçu de la sélection")).toBeVisible();
      canvasElement.dataset.languageChecked = "passed";
    } finally {
      changeLanguage(previous);
    }
  },
};
export const NavigationAndSelection: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const folder = await c.findByRole("option", { name: /Aurora/ });
    await userEvent.click(folder);
    const first = await c.findByRole("option", { name: /Horizons/ });
    await userEvent.click(first);
    await expect(c.getByLabelText("Aperçu de la sélection")).toHaveTextContent("96 kHz");
    await userEvent.keyboard("{Shift>}{ArrowDown}{/Shift}");
    await expect(c.getAllByRole("option", { selected: true })).toHaveLength(2);
    await userEvent.click(c.getByRole("button", { name: "Ajouter à la file" }));
    await expect(c.getByLabelText("Dernière action")).toHaveTextContent("append");
    await userEvent.click(c.getByRole("button", { name: "Dossier parent" }));
    await c.findByRole("option", { name: /Grande bibliothèque/ });
    await userEvent.click(c.getByRole("button", { name: "Précédent" }));
    await c.findByRole("option", { name: /Horizons/ });
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const Pagination: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Grande bibliothèque/ }));
    await waitFor(() => expect(c.getAllByRole("option")).toHaveLength(100));
    await userEvent.click(c.getAllByRole("option")[0]!);
    await userEvent.click(c.getByRole("button", { name: "Charger la suite" }));
    await waitFor(() => expect(c.getAllByRole("option")).toHaveLength(200));
    await expect(c.getAllByRole("option", { selected: true })).toHaveLength(1);
    await userEvent.click(c.getByRole("button", { name: "Actualiser" }));
    await waitFor(() => expect(c.getAllByRole("option")).toHaveLength(100));
    await expect(c.queryByRole("alert")).not.toBeInTheDocument();
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const ErrorAndRetry: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Erreur temporaire/ }));
    await c.findByRole("alert");
    await expect(c.getByRole("option", { name: /Aurora/ })).toBeInTheDocument();
    await userEvent.click(c.getByRole("button", { name: "Réessayer" }));
    await waitFor(() => expect(c.queryByRole("alert")).not.toBeInTheDocument());
    await expect(await c.findByText("Ce dossier est vide.")).toBeInTheDocument();
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const FilterAndGrid: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Aurora/ }));
    await c.findByRole("option", { name: /Horizons/ });
    await userEvent.click(c.getByRole("button", { name: "Vue grille" }));
    await userEvent.type(c.getByRole("searchbox"), "equinoxe");
    await expect(c.getAllByRole("option")).toHaveLength(1);
    await userEvent.clear(c.getByRole("searchbox"));
    await userEvent.click(c.getByRole("checkbox", { name: "Audio uniquement" }));
    await expect(c.getAllByRole("option")).toHaveLength(3);
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const CancelAndContext: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Lecture lente/ }));
    await userEvent.click(await c.findByRole("button", { name: "Annuler" }));
    await expect(c.getByRole("alert")).toHaveTextContent("annulé");
    await userEvent.click(c.getByRole("button", { name: "Changer de contexte" }));
    await c.findByRole("option", { name: /Aurora/ });
    await expect(c.queryByRole("alert")).not.toBeInTheDocument();
    canvasElement.dataset.uiChecked = "passed";
  },
};
export const NoLibraries: Story = { args: { empty: true } };
export const Loading: Story = { args: { slow: true } };
export const Narrow: Story = { args: { narrow: true } };

export const TapMultipleSelection: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Aurora/ }));
    await c.findByRole("option", { name: /Horizons/ });
    await userEvent.click(c.getByRole("button", { name: "Sélection multiple" }));
    await userEvent.click(c.getByRole("option", { name: /Horizons/ }));
    await userEvent.click(c.getByRole("option", { name: /Équinoxe/ }));
    await expect(c.getAllByRole("option", { selected: true })).toHaveLength(2);
    await userEvent.click(c.getByRole("option", { name: /Horizons/ }));
    await expect(c.getAllByRole("option", { selected: true })).toHaveLength(1);
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const ToolbarFeedback: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("option", { name: /Aurora/ });
    for (const name of [
      "Précédent",
      "Suivant",
      "Dossier parent",
      "Actualiser",
      "Vue liste",
      "Vue grille",
    ]) {
      const bounds = c.getByRole("button", { name }).getBoundingClientRect();
      await expect(bounds.width).toBe(bounds.height);
    }
    const multiple = c.getByRole("button", { name: "Sélection multiple" });
    const inactive = getComputedStyle(multiple).backgroundColor;
    await userEvent.click(multiple);
    await expect(multiple).toHaveAttribute("aria-pressed", "true");
    await waitFor(() => expect(getComputedStyle(multiple).backgroundColor).not.toBe(inactive));
    await userEvent.click(c.getByRole("option", { name: /Aurora/ }));
    await expect(c.getByRole("option", { name: /Aurora/ })).toHaveAttribute(
      "aria-selected",
      "true",
    );
    expect(c.getByRole("button", { name: "Lire" })).toBeDisabled();
    expect(
      within(c.getByRole("option", { name: /Aurora/ })).queryByRole("button", { name: /Lire/ }),
    ).toBeNull();
    await userEvent.keyboard("{Enter}");
    await c.findByRole("option", { name: /Horizons/ });
    const refresh = c.getByRole("button", { name: "Actualiser" });
    await userEvent.click(refresh);
    await expect(refresh).toHaveAttribute("aria-busy", "true");
    const icon = refresh.querySelector(".folder-browser-refresh")!;
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches)
      await expect(getComputedStyle(icon).animationName).toBe("phemios-spin");
    await new Promise((resolve) => setTimeout(resolve, 900));
    await expect(refresh).toHaveAttribute("aria-busy", "true");
    await waitFor(() => expect(refresh).toHaveAttribute("aria-busy", "false"));
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const FavoriteIsolationAndActions: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Aurora/ }));
    await c.findByRole("option", { name: /Horizons/ });
    await userEvent.click(c.getByRole("button", { name: "Favori" }));
    const sidebar = within(c.getByRole("navigation", { name: "Racines de la bibliothèque" }));
    await expect(sidebar.getByRole("button", { name: "Aurora — Sessions" })).toBeInTheDocument();
    await userEvent.click(c.getByRole("option", { name: /Digital Booklet/ }));
    expect(c.getByRole("button", { name: "Lire" })).toBeDisabled();
    await userEvent.click(
      within(c.getByRole("option", { name: /Digital Booklet/ })).getByRole("button", {
        name: /Télécharger/,
      }),
    );
    await expect(c.getByLabelText("Dernière action")).toHaveTextContent(
      "download : Digital Booklet",
    );
    await userEvent.click(c.getByRole("button", { name: "Afficher dans l’explorateur" }));
    await expect(c.getByLabelText("Dernière action")).toHaveTextContent("reveal : Digital Booklet");
    await userEvent.click(c.getByRole("button", { name: "Changer de contexte" }));
    await c.findByRole("option", { name: /Aurora/ });
    await expect(
      sidebar.queryByRole("button", { name: "Aurora — Sessions" }),
    ).not.toBeInTheDocument();
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const LongNames: Story = {
  args: { longNames: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Aurora/ }));
    await c.findByRole("option", { name: /Concert intégral/ });
    for (const mode of ["Vue liste", "Vue grille"]) {
      await userEvent.click(c.getByRole("button", { name: mode }));
      const rows = c.getByRole("listbox", { name: "Contenu du dossier" });
      for (const row of c.getAllByRole("option")) {
        const label = row.querySelector<HTMLElement>(".folder-browser-entry-name")!;
        const frame = row.getBoundingClientRect(),
          text = label.getBoundingClientRect();
        await expect(text.left).toBeGreaterThanOrEqual(frame.left);
        await expect(text.right).toBeLessThanOrEqual(frame.right);
        await expect(getComputedStyle(label).textOverflow).toBe("ellipsis");
        await expect(label).toHaveAttribute("title", label.textContent!.trim());
      }
      await expect(rows.scrollWidth).toBeLessThanOrEqual(rows.clientWidth);
    }
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const FullView: Story = {
  render: () => {
    const provider = demoProvider(30);
    return (
      <main style={{ height: "600px", width: "100%" }}>
        <section class="folders-page" aria-label="Dossiers">
          <FolderBrowser roots={demoRoots} provider={provider} scope="full-view" />
        </section>
      </main>
    );
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => expect(canvasElement.querySelector(".folder-browser-row")).not.toBeNull());
    const main = canvasElement.querySelector("main")!;
    const page = canvasElement.querySelector<HTMLElement>(".folders-page")!;
    const browser = page.querySelector<HTMLElement>(".folder-browser")!;
    const pane = page.querySelector<HTMLElement>(".folder-browser-workspace")!;
    for (const height of [600, 360]) {
      main.style.height = `${height}px`;
      await waitFor(() => {
        const a = main.getBoundingClientRect(),
          b = browser.getBoundingClientRect();
        expect(Math.abs(a.width - b.width)).toBeLessThan(1);
        expect(Math.abs(a.height - b.height)).toBeLessThan(1);
        expect(Math.abs(a.top - b.top)).toBeLessThan(1);
        expect(page.scrollHeight).toBeLessThanOrEqual(page.clientHeight + 1);
        expect(pane.getBoundingClientRect().height).toBeGreaterThan(0);
      });
    }
    expect(page.querySelector("h1")).toBeNull();
    expect(getComputedStyle(browser).borderTopWidth).toBe("0px");
    canvasElement.dataset.fullViewChecked = "passed";
  },
};

export const ContentAndDownloads: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    const directory = await c.findByRole("option", { name: /Aurora/ });
    expect(within(directory).queryByRole("button", { name: /Lire/ })).toBeNull();
    await userEvent.click(directory);
    const listAudio = await c.findByRole("option", { name: /Horizons/ });
    expect(
      within(listAudio)
        .getByRole("button", { name: /Télécharger/ })
        .getBoundingClientRect().right,
    ).toBeLessThanOrEqual(
      within(listAudio).getByRole("button", { name: /Lire/ }).getBoundingClientRect().left,
    );
    expect(
      within(c.getByRole("option", { name: /analysis.json/ })).queryByRole("button", {
        name: /Lire/,
      }),
    ).toBeNull();
    expect(c.queryByRole("button", { name: "Ouvrir" })).toBeNull();
    await userEvent.click(await c.findByRole("option", { name: /album.m3u8/ }));
    await waitFor(() =>
      expect(canvasElement.querySelector("pre")?.textContent).toContain("#EXTM3U"),
    );
    expect(c.getByTestId("preview-reads")).toHaveTextContent("1");
    await userEvent.click(c.getByRole("button", { name: "Agrandir le fichier" }));
    await waitFor(() =>
      expect(
        canvasElement.querySelector(".folder-content-view.is-full pre")?.textContent,
      ).toContain("First Light.flac"),
    );
    await userEvent.click(c.getByRole("button", { name: "Fermer le fichier" }));
    expect(c.getByTestId("preview-reads")).toHaveTextContent("1");
    await userEvent.click(await c.findByRole("option", { name: /analysis.json/ }));
    await waitFor(() =>
      expect(canvasElement.querySelector("pre")?.textContent).toContain("true_peak_db"),
    );
    await userEvent.click(c.getByRole("button", { name: "Agrandir le fichier" }));
    expect(canvasElement.querySelector(".folder-browser-rows")).not.toBeVisible();
    await waitFor(() =>
      expect(canvasElement.querySelector("pre")?.textContent).toContain("true_peak_db"),
    );
    await userEvent.click(c.getByRole("button", { name: "Fermer le fichier" }));
    const json = await c.findByRole("option", { name: /analysis.json/ });
    await userEvent.click(within(json).getByRole("button", { name: /Télécharger/ }));
    expect(canvasElement.querySelector(".folder-browser-footer")?.textContent).toContain(
      "1 sélectionné",
    );
    await userEvent.click(c.getByRole("option", { name: /analysis.log/ }));
    await waitFor(() =>
      expect(canvasElement.querySelector("pre")?.textContent).toContain("Analysis complete"),
    );
    await userEvent.click(c.getByRole("button", { name: "Agrandir le fichier" }));
    await waitFor(() =>
      expect(canvasElement.querySelector(".folder-content-view.is-full")).not.toBeNull(),
    );
    await userEvent.keyboard("{Escape}");
    await c.findByRole("option", { name: /analysis.log/ });
    await userEvent.click(c.getByRole("option", { name: /folder.jpg/ }));
    await waitFor(() =>
      expect(canvasElement.querySelector(".folder-content-view img")).not.toBeNull(),
    );
    await userEvent.click(c.getByRole("button", { name: "Vue grille" }));
    const audio = c.getByRole("option", { name: /Horizons/ });
    const row = audio.getBoundingClientRect();
    const play = within(audio).getByRole("button", { name: /Lire/ }).getBoundingClientRect();
    const download = within(audio)
      .getByRole("button", { name: /Télécharger/ })
      .getBoundingClientRect();
    expect(play.right).toBeLessThanOrEqual(row.right);
    expect(download.right).toBeLessThanOrEqual(play.left);
    expect(Math.abs(download.top - play.top)).toBeLessThan(1);
    await userEvent.click(within(audio).getByRole("button", { name: /Lire/ }));
    expect(canvasElement.querySelector(".folder-browser-footer")?.textContent).toContain(
      "1 sélectionné",
    );
    canvasElement.dataset.uiChecked = "passed";
  },
};

export const PreviewRefresh: Story = {
  render: () => {
    const [text, setText] = createSignal("Contenu initial"),
      [reads, setReads] = createSignal(0);
    const fixture = demoProvider(30);
    const provider = {
      ...fixture,
      async preview() {
        setReads((count) => count + 1);
        return { kind: "text" as const, text: text() };
      },
    };
    return (
      <>
        <FolderBrowser roots={demoRoots} provider={provider} scope="refresh-test" />
        <Button onClick={() => setText("Contenu mis à jour")}>
          Modifier le fichier sur le disque
        </Button>
        <output data-testid="preview-reads" hidden>
          {reads()}
        </output>
      </>
    );
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Aurora/ }));
    await userEvent.click(await c.findByRole("option", { name: /analysis.log/ }));
    await c.findByText("Contenu initial");
    await userEvent.click(c.getByRole("button", { name: "Modifier le fichier sur le disque" }));
    expect(c.getByTestId("preview-reads")).toHaveTextContent("1");
    await userEvent.click(c.getByRole("button", { name: "Actualiser" }));
    await c.findByText("Contenu mis à jour");
    const row = c.getByRole("option", { name: /analysis.log/ });
    expect(row).toHaveAttribute("aria-selected", "true");
    await userEvent.click(c.getByRole("button", { name: "Agrandir l’aperçu" }));
    expect(await c.findByRole("region", { name: "Contenu de analysis.log" })).toHaveTextContent(
      "Contenu mis à jour",
    );
    expect(c.getByTestId("preview-reads")).toHaveTextContent("2");
    canvasElement.dataset.previewRefreshChecked = "passed";
  },
};

export const FavouriteState: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("option", { name: /Aurora/ });
    const favourite = c.getByRole("button", { name: "Favori" });
    expect(favourite).toHaveAttribute("aria-pressed", "false");
    const background = getComputedStyle(favourite).backgroundColor;
    await userEvent.click(favourite);
    expect(favourite).toHaveAttribute("aria-pressed", "true");
    expect(getComputedStyle(favourite.querySelector("svg")!).fill).not.toBe("none");
    expect(getComputedStyle(favourite).backgroundColor).toBe(background);
    expect(favourite).not.toHaveClass("button-primary");
    await userEvent.click(favourite);
    expect(favourite).toHaveAttribute("aria-pressed", "false");
  },
};

export const FixedFileToolbar: Story = {
  ...FullView,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Grande bibliothèque/ }));
    await c.findByRole("option", { name: /100 —/ });
    const scroller = canvasElement.querySelector<HTMLElement>(".folder-browser-list")!;
    const controls = canvasElement.querySelector(".folder-browser-actions")!;
    const top = controls.getBoundingClientRect().top;
    expect(scroller.scrollHeight).toBeGreaterThan(scroller.clientHeight);
    expect(scroller.clientHeight).toBeGreaterThan(60);
    scroller.scrollTop = scroller.scrollHeight;
    expect(scroller.scrollTop).toBeGreaterThan(0);
    expect(controls.getBoundingClientRect().top).toBe(top);
    expect(canvasElement.querySelector(".folder-browser-main")!.scrollTop).toBe(0);
    canvasElement.dataset.scrollChecked = "passed";
  },
};

export const DeniedFolder: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Lecture lente/ }));
    expect(c.getByRole("listbox")).toHaveAttribute("aria-busy", "true");
    for (const row of c.getAllByRole("option")) expect(getComputedStyle(row).opacity).toBe("1");
    await userEvent.click(c.getByRole("button", { name: "Annuler" }));
    expect(c.getByRole("listbox")).toHaveAttribute("aria-busy", "false");
    for (const grid of [false, true]) {
      if (grid) await userEvent.click(c.getByRole("button", { name: "Vue grille" }));
      const folder = await c.findByRole("option", { name: /Dossier inaccessible/ });
      expect(folder.querySelector(".folder-browser-entry-lock")).not.toBeNull();
      await userEvent.click(folder);
      await expect(c.getByRole("alert")).toHaveTextContent(/Accès refusé.*Dossier inaccessible/);
      expect(c.getByLabelText("Chemin du dossier")).toHaveTextContent("Musique");
      expect(c.getByRole("listbox")).toHaveAttribute("aria-busy", "false");
      expect(getComputedStyle(folder).opacity).toBe("1");
      await userEvent.keyboard("{Enter}");
      expect(c.getByRole("listbox")).toHaveAttribute("aria-busy", "false");
      expect(c.queryByRole("button", { name: "Réessayer" })).not.toBeInTheDocument();
    }
    canvasElement.dataset.denialChecked = "passed";
  },
};

export const MarkdownReading: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Aurora/ }));
    await userEvent.click(await c.findByRole("option", { name: /Notes.md/ }));
    await expect(c.getByLabelText("Aperçu de la sélection")).toHaveTextContent(
      "# Notes de session",
    );
    await userEvent.click(c.getByRole("button", { name: "Agrandir l’aperçu" }));
    const view = await c.findByRole("region", { name: "Contenu de Notes.md" });
    await within(view).findByRole("heading", { name: "Notes de session" });
    await expect(
      view.querySelector("script, img[src], a[href], [contenteditable=true]"),
    ).toBeNull();
    await expect(c.queryByRole("searchbox")).not.toBeInTheDocument();
    await userEvent.click(c.getByRole("button", { name: "Texte brut" }));
    await expect(view.querySelector("pre")).toHaveTextContent("# Notes de session");
    await expect(
      within(view).queryByRole("heading", { name: "Notes de session" }),
    ).not.toBeInTheDocument();
    await userEvent.click(c.getByRole("button", { name: "Mise en forme" }));
    await within(view).findByRole("heading", { name: "Notes de session" });
    const bounds = view.getBoundingClientRect();
    const document = view.querySelector(".ProseMirror")!.getBoundingClientRect();
    await expect(document.left - bounds.left).toBeGreaterThanOrEqual(15);
    await expect(bounds.right - document.right).toBeGreaterThanOrEqual(15);
    const modes = within(view).getByRole("group", { name: "Affichage Markdown" });
    for (const button of modes.querySelectorAll("button")) {
      await expect(button.textContent).toBe("");
      await expect(button.querySelector("svg")).not.toBeNull();
    }
    const header = view.querySelector("header")!;
    const title = header.querySelector("strong")!.getBoundingClientRect();
    const close = within(header)
      .getByRole("button", { name: "Fermer le fichier" })
      .getBoundingClientRect();
    await expect(
      Math.abs((title.top + title.bottom) / 2 - (close.top + close.bottom) / 2),
    ).toBeLessThan(2);
    const controls = header.getBoundingClientRect();
    await expect(controls.width).toBeLessThanOrEqual(view.getBoundingClientRect().width + 1);
    await userEvent.click(c.getByRole("button", { name: "Fermer le fichier" }));
    await c.findByRole("option", { name: /Notes.md/ });
    canvasElement.dataset.markdownChecked = "passed";
  },
};
export const MarkdownReadingNarrow: Story = {
  ...MarkdownReading,
  args: { narrow: true },
};

export const PreviewKeepsScrollAndHeight: Story = {
  ...FullView,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Aurora/ }));
    for (const name of ["analysis.json", "analysis.log", "album.m3u8", "Notes.md", "folder.jpg"]) {
      const option = await c.findByRole("option", {
        name: new RegExp(name.replaceAll(".", "\\.")),
      });
      await userEvent.click(option);
      const list = canvasElement.querySelector<HTMLElement>(".folder-browser-list")!;
      list.scrollTop = 80;
      const scroll = list.scrollTop;
      expect(scroll).toBeGreaterThan(0);
      const bounds = canvasElement.querySelector(".folder-browser")!.getBoundingClientRect();
      await userEvent.click(c.getByRole("button", { name: "Agrandir le fichier" }));
      const view = await c.findByRole("region", { name: `Contenu de ${name}` });
      const full = view.getBoundingClientRect();
      expect(Math.abs(full.bottom - bounds.bottom)).toBeLessThan(2);
      expect(Math.abs(full.top - bounds.top)).toBeLessThan(2);
      expect(canvasElement.querySelector(".folder-browser-list")).toBe(list);
      expect(list).not.toBeVisible();
      await userEvent.click(within(view).getByRole("button", { name: "Fermer le fichier" }));
      expect(list).toBeVisible();
      expect(list.scrollTop).toBe(scroll);
      expect(option).toHaveAttribute("aria-selected", "true");
    }
    canvasElement.dataset.previewPositionChecked = "passed";
  },
};

export const TextFramesFillTheSameSpace: Story = {
  ...FullView,
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.click(await c.findByRole("option", { name: /Aurora/ }));
    const heights: number[] = [];
    for (const name of ["analysis.json", "Notes.md"]) {
      await userEvent.click(
        await c.findByRole("option", { name: new RegExp(name.replaceAll(".", "\\.")) }),
      );
      await userEvent.click(c.getByRole("button", { name: "Agrandir le fichier" }));
      const view = await c.findByRole("region", { name: `Contenu de ${name}` });
      await waitFor(() => expect(view.querySelector(".folder-content-body")).not.toBeNull());
      if (name.endsWith(".md"))
        await within(view).findByRole("heading", { name: "Notes de session" });
      const body = view.querySelector(".folder-content-body")!.getBoundingClientRect();
      const document = view
        .querySelector(".folder-content-body > pre, .folder-content-body > .note-editor")!
        .getBoundingClientRect();
      expect(Math.abs(document.height - (body.height - 32))).toBeLessThan(2);
      heights.push(document.height);
      await userEvent.click(within(view).getByRole("button", { name: "Fermer le fichier" }));
    }
    expect(Math.abs(heights[0]! - heights[1]!)).toBeLessThan(2);
    canvasElement.dataset.textFramesChecked = "passed";
  },
};

const longRootName = "COLLECTION_MUSICALE_FICTIVE_2026".repeat(3);
const longRoots = demoRoots.map((root, index) => (index ? root : { ...root, name: longRootName }));
const demoLongRootProvider = demoProvider(0);
const longRootProvider: typeof demoLongRootProvider = {
  ...demoLongRootProvider,
  async list(...args) {
    const page = await demoLongRootProvider.list(...args);
    const root = longRoots.find(
      ({ id, rootId }) => id === page.location.id && rootId === page.location.rootId,
    );
    return root ? { ...page, location: { ...page.location, name: root.name } } : page;
  },
};
/** Unbroken root and pinned folder names stay inside their framed sidebar buttons. */
export const LongRootName: Story = {
  render: () => (
    <div style={{ width: "100%", "max-width": "1000px" }}>
      <FolderBrowser roots={longRoots} provider={longRootProvider} scope="long-root" />
    </div>
  ),
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await c.findByRole("option", { name: /Aurora/ });
    await userEvent.click(c.getByRole("button", { name: "Favori" }));
    const sidebar = canvasElement.querySelector<HTMLElement>(".folder-browser-sidebar")!;
    const buttons = within(sidebar).getAllByRole("button", { name: longRootName });
    expect(buttons).toHaveLength(2);
    for (const button of buttons) {
      const label = button.querySelector("span")!;
      const range = document.createRange();
      range.selectNodeContents(label);
      expect(button).toHaveAttribute("title", longRootName);
      expect(range.getClientRects().length).toBeGreaterThan(1);
      expect(range.getBoundingClientRect().right).toBeLessThanOrEqual(
        button.getBoundingClientRect().right,
      );
    }
    expect(sidebar.scrollWidth).toBeLessThanOrEqual(sidebar.clientWidth);
    canvasElement.dataset.longRootChecked = "passed";
  },
};

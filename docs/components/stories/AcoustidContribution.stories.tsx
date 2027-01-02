import { createSignal } from "solid-js";
import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { expect, userEvent, within } from "storybook/test";
import { AcoustidContributionView } from "../../../src/components/AcoustidContributionView";
import type { ContributionPage } from "../../../src/library/acoustid-contribution";

const page: ContributionPage = {
  offset: 0,
  size: 100,
  total: 3,
  sent: 12,
  known: 240,
  noFingerprint: 8,
  noRecording: 31,
  sharedSource: 0,
  items: [
    "Ouverture",
    "Une composition au titre particulièrement long pour vérifier le retour à la ligne",
    "Final",
  ].map((title, at) => ({
    reference: `track:${at}`,
    title,
    artist: "Ensemble Horizons",
    album: at === 2 ? null : "Les rivages du nord",
    recording: `${at}1111111-1111-4111-8111-111111111111`,
    conflict: at === 1 ? "22222222-2222-4222-8222-222222222222" : null,
  })),
};
const meta = {
  title: "Settings/AcoustidContribution",
  component: AcoustidContributionView,
} satisfies Meta<typeof AcoustidContributionView>;
export default meta;
type Story = StoryObj<typeof meta>;

function Contribution(args: { page: ContributionPage; unasked: boolean }) {
  const [chosen, setChosen] = createSignal<ReadonlySet<string>>(new Set<string>());
  const [sending, setSending] = createSignal(false);
  const [stopping, setStopping] = createSignal(false);
  return (
    <section class="page">
      <div class="settings-card settings-services">
        <AcoustidContributionView
          page={args.page}
          unasked={args.unasked}
          chosen={chosen()}
          progress={sending() ? { done: 1, total: 3 } : undefined}
          stopping={stopping()}
          onChoose={(references, add) =>
            setChosen(
              new Set(
                add
                  ? [...chosen(), ...references]
                  : [...chosen()].filter((row) => !references.includes(row)),
              ),
            )
          }
          onOffset={() => {}}
          onSend={() => setSending(true)}
          onStop={() => setStopping(true)}
        />
      </div>
    </section>
  );
}

export const Review: Story = {
  args: {
    page,
    unasked: false,
    chosen: new Set<string>(),
    stopping: false,
    onChoose: () => {},
    onOffset: () => {},
    onSend: () => {},
    onStop: () => {},
  },
  render: Contribution,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const all = canvas.getByRole("checkbox", { name: "Toutes les pistes de cette page" });
    expect(all).not.toBeChecked();
    expect(canvas.getByRole("link", { name: "Voir l’autre enregistrement" })).toBeVisible();
    expect(canvas.getByText(/12 déjà envoyées/)).toBeVisible();
    expect(canvas.queryByText(/image de disque/)).toBeNull();
    expect(canvas.queryByText(/lancez d’abord la recherche/)).toBeNull();
    expect(canvas.getByRole("button", { name: "Envoyer les pistes cochées (0)" })).toBeDisabled();
    await userEvent.click(all);
    expect(all).toBeChecked();
    await userEvent.click(canvas.getByRole("button", { name: "Envoyer les pistes cochées (3)" }));
    expect(all).toBeDisabled();
    expect(canvas.getByRole("status")).toHaveTextContent("1 / 3 pistes traitées");
    await userEvent.click(canvas.getByRole("button", { name: "Arrêter l’envoi" }));
    expect(canvas.getByRole("button", { name: "Arrêt après ce groupe…" })).toBeDisabled();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.contributionChecked = "passed";
  },
};

/** AcoustID has not been asked about any track yet. */
export const NeverLookedUp: Story = {
  args: {
    ...Review.args,
    unasked: true,
    page: { ...page, known: 0, items: page.items.map((row) => ({ ...row, conflict: null })) },
  },
  render: Contribution,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    expect(canvas.getByText(/lancez d’abord la recherche/)).toBeVisible();
    for (const box of canvas.getAllByRole("checkbox")) expect(box).not.toBeChecked();
    expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(window.innerWidth);
    canvasElement.dataset.contributionChecked = "passed";
  },
};

import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal } from "solid-js";
import { expect, userEvent, within } from "storybook/test";
import { ListenBrainzSettingsView } from "../../../src/components/ListenBrainzSettingsView";
import type { ListenBrainzStatus } from "../../../src/library/listenbrainz";
const empty: ListenBrainzStatus = {
  configured: false,
  username: null,
  enabled: false,
  pending: 0,
  sent: 0,
  last_sent_at: null,
  retry_at: 0,
  error: null,
};
const meta = {
  title: "Settings/ListenBrainz",
  args: {
    supported: true,
    busy: false,
    refused: false,
    readonly: false,
    configured: false,
    enabled: false,
    pending: 0,
    problem: "",
  },
  render: (args) => {
    const [value, setValue] = createSignal(""),
      [status, setStatus] = createSignal(
        args.configured
          ? {
              ...empty,
              configured: true,
              username: "camille-listens",
              enabled: args.enabled,
              pending: args.pending,
            }
          : empty,
      ),
      [error, setError] = createSignal(args.problem);
    return (
      <section class="settings-page">
        <div class="settings-card settings-services">
          <h2>Sources externes</h2>
          <ListenBrainzSettingsView
            account="Local · Camille"
            supported={args.supported}
            readonly={args.readonly}
            value={value()}
            status={status()}
            error={error()}
            busy={args.busy}
            onInput={setValue}
            onSave={(remove) => {
              setValue("");
              setError("");
              setStatus(
                remove ? empty : { ...empty, configured: true, username: "camille-listens" },
              );
            }}
            onEnabled={(enabled) => {
              if (args.refused) setError("Le compte a changé. Reconnectez-vous.");
              else setStatus((s) => ({ ...s, enabled }));
            }}
            onSync={() => {
              setError("");
              setStatus((s) => ({ ...s, sent: s.sent + s.pending, pending: 0 }));
            }}
          />
        </div>
      </section>
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const Lifecycle: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement),
      save = c.getByRole("button", { name: "Enregistrer" }),
      remove = c.getByRole("button", { name: "Supprimer la clé" }),
      toggle = c.getByRole("checkbox", { name: "Envoyer automatiquement mes prochaines écoutes" });
    expect(save).toBeDisabled();
    expect(remove).toBeDisabled();
    expect(toggle).toBeDisabled();
    await userEvent.type(
      c.getByLabelText("Clé ListenBrainz (jeton personnel) · absente"),
      "fictional-token-only",
    );
    await userEvent.click(save);
    expect(c.getByLabelText("Clé ListenBrainz (jeton personnel) · configurée")).toBeDisabled();
    expect(c.getByLabelText("Clé ListenBrainz (jeton personnel) · configurée")).toHaveValue("");
    expect(toggle).not.toBeChecked();
    expect(toggle).toBeEnabled();
    expect(remove).toBeEnabled();
    await userEvent.click(toggle);
    expect(toggle).toBeChecked();
    await userEvent.click(toggle);
    expect(toggle).not.toBeChecked();
    await userEvent.click(remove);
    expect(toggle).toBeDisabled();
    expect(remove).toBeDisabled();
    for (const control of c.getAllByRole("button")) {
      const box = control.getBoundingClientRect();
      expect(box.left).toBeGreaterThanOrEqual(0);
      expect(box.right).toBeLessThanOrEqual(innerWidth);
    }
    canvasElement.dataset.listenbrainzChecked = "passed";
  },
};
export const Refused: Story = {
  args: { refused: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await userEvent.type(
      c.getByLabelText("Clé ListenBrainz (jeton personnel) · absente"),
      "fictional-token-only",
    );
    await userEvent.click(c.getByRole("button", { name: "Enregistrer" }));
    await userEvent.click(c.getByRole("checkbox"));
    expect(c.getByRole("checkbox")).not.toBeChecked();
    expect(c.getByRole("alert")).toHaveTextContent("Le compte a changé");
    canvasElement.dataset.listenbrainzChecked = "passed";
  },
};
export const Busy: Story = { args: { busy: true } };
export const OldHost: Story = { args: { supported: false } };
export const Readonly: Story = { args: { readonly: true } };

export const Active: Story = { args: { configured: true, enabled: true } };
export const QueueRetry: Story = {
  args: {
    configured: true,
    enabled: true,
    pending: 3,
    problem: "ListenBrainz est inaccessible. Les écoutes restent en attente.",
  },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    expect(c.getByRole("alert")).toBeVisible();
    expect(c.getByText(/0 écoute.*3 en attente/)).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Synchroniser les écoutes" }));
    expect(c.queryByRole("alert")).toBeNull();
    expect(c.getByText(/3 écoute.*0 en attente/)).toBeVisible();
    canvasElement.dataset.listenbrainzChecked = "passed";
  },
};

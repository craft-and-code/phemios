import type { Meta, StoryObj } from "storybook-solidjs-vite";
import { createSignal, Show } from "solid-js";
import { expect, userEvent, within, waitFor } from "storybook/test";
import { createParentalAdmin } from "../../../src/library/parental-admin";
import { defaultParentalPolicy } from "../../../src/library/parental-controls";
import { changeParentalContent } from "../../../src/library/parental-content";
import { ParentalPolicyForm } from "../../../src/components/ParentalPolicyForm";
import { ParentalContentSelection } from "../../../src/components/ParentalContentSelection";
import { Feedback } from "../../../src/components/Feedback";
import { ActionButton } from "../../../src/components/ActionButton";
import type { AccountSession } from "../../../src/library/server";
import type { SourceId } from "../../../src/library/sources";
function Demo(props: { refused?: boolean; loadRefused?: boolean }) {
  const session: AccountSession = {
    server: "http://fixture.invalid",
    nativeSession: "admin-fixture",
    account: { id: "parent", username: "parent", role: "admin" },
  };
  const scope = {
    source: "local" as const,
    session,
    target: { id: "child", username: "child", role: "user" as const, enabled: true },
  };
  const [parent, setParent] = createSignal(true);
  let stored = {
    owner: "child",
    revision: 0,
    policy: {
      ...defaultParentalPolicy("Europe/Paris"),
      blocked_albums: [] as string[],
      blocked_tracks: [] as string[],
      hidden_menus: [] as string[],
    },
  };
  const request: Parameters<typeof createParentalAdmin>[1] = async <T,>(
    path: string,
    _query: Record<string, string> = {},
    method = "GET",
    body: unknown = null,
    source: SourceId = "local",
    captured?: AccountSession,
  ): Promise<T> => {
    if (
      path !== "/api/admin/v1/accounts/child/parental" ||
      source !== "local" ||
      captured !== session
    )
      throw Error("Wrong account scope");
    if (method === "GET" && props.loadRefused)
      throw Error("Impossible de lire les règles de ce compte.");
    if (method === "PUT") {
      if (props.refused) throw Error("Enregistrement refusé : le moteur doit être mis à jour.");
      const change = body as {
        expected_owner: string;
        expected_revision: number;
        policy: typeof stored.policy;
      };
      if (change.expected_owner !== stored.owner || change.expected_revision !== stored.revision)
        throw Error("Account conflict");
      stored = { ...stored, revision: stored.revision + 1, policy: structuredClone(change.policy) };
    }
    return structuredClone(stored) as T;
  };
  const admin = createParentalAdmin(() => (parent() ? scope : undefined), request);
  const reference = "release:fictional-edition";
  return (
    <div class="settings-card settings-parental">
      <h2>Contrôle parental · Example account</h2>
      <ActionButton type="button" onClick={() => setParent(!parent())}>
        {parent() ? "Se connecter avec le compte utilisateur" : "Revenir au compte Admin"}
      </ActionButton>
      <Show when={parent() && !admin.draft()}>
        <Feedback error persistent message={admin.error()} />
      </Show>
      <Show
        when={admin.draft()}
        fallback={
          <Show when={!parent()}>
            <p role="status">Compte utilisateur · règles enregistrées</p>
          </Show>
        }
      >
        {(policy) => (
          <ParentalPolicyForm
            policy={policy()}
            busy={admin.saving()}
            dirty={admin.dirty()}
            error={admin.error()}
            message={admin.message()}
            onChange={admin.update}
            onSave={admin.save}
            onReset={admin.reset}
            contentPicker={
              <ParentalContentSelection
                policy={policy()}
                disabled={admin.saving() || !policy().enabled}
                label={() => "Example Album — édition avec un titre long"}
                onChange={admin.update}
              >
                <ActionButton
                  type="button"
                  icon="plus"
                  disabled={!policy().enabled || !!policy().blocked_albums?.includes(reference)}
                  onClick={() => admin.update(changeParentalContent(policy(), reference, true))}
                >
                  Masquer Example Album
                </ActionButton>
              </ParentalContentSelection>
            }
          />
        )}
      </Show>
    </div>
  );
}
export default { title: "Settings/ParentalPersistence", component: Demo } satisfies Meta<
  typeof Demo
>;
type Story = StoryObj<typeof Demo>;
export const SaveAndReturn: Story = {
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(
        c.getByRole("checkbox", { name: "Activer le contrôle parental pour ce compte" }),
      ).toBeEnabled(),
    );
    await userEvent.click(
      c.getByRole("checkbox", { name: "Activer le contrôle parental pour ce compte" }),
    );
    await userEvent.click(c.getByRole("button", { name: "Masquer Example Album" }));
    await userEvent.click(c.getByRole("checkbox", { name: "Collection physique" }));
    expect(c.getByText(/Modifications non enregistrées/)).toBeVisible();
    await userEvent.click(c.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(c.getByRole("button", { name: "Enregistrer" })).toBeDisabled());
    expect(c.getByText("Contrôle parental enregistré.")).toBeVisible();
    await userEvent.click(
      c.getByRole("button", { name: "Se connecter avec le compte utilisateur" }),
    );
    await waitFor(() =>
      expect(c.queryByRole("checkbox", { name: "Collection physique" })).toBeNull(),
    );
    await userEvent.click(c.getByRole("button", { name: "Revenir au compte Admin" }));
    await waitFor(() =>
      expect(c.getByRole("checkbox", { name: "Collection physique" })).toBeChecked(),
    );
    expect(c.getByRole("button", { name: /Rendre visible Example Album/ })).toBeEnabled();
    expect(c.getByRole("button", { name: "Masquer Example Album" })).toBeDisabled();
    expect(c.queryByText(/Modifications non enregistrées/)).toBeNull();
    canvasElement.dataset.parentalPersistenceChecked = "passed";
  },
};
export const Refused: Story = {
  args: { refused: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(
        c.getByRole("checkbox", { name: "Activer le contrôle parental pour ce compte" }),
      ).toBeEnabled(),
    );
    await userEvent.click(
      c.getByRole("checkbox", { name: "Activer le contrôle parental pour ce compte" }),
    );
    await userEvent.click(c.getByRole("button", { name: "Masquer Example Album" }));
    await userEvent.click(c.getByRole("button", { name: "Enregistrer" }));
    await waitFor(() => expect(c.getByRole("alert")).toHaveTextContent("Enregistrement refusé"));
    expect(c.getByRole("button", { name: /Rendre visible Example Album/ })).toBeEnabled();
    expect(c.getByText(/Modifications non enregistrées/)).toBeVisible();
  },
};

export const LoadRefused: Story = {
  args: { loadRefused: true },
  play: async ({ canvasElement }) => {
    const c = within(canvasElement);
    await waitFor(() =>
      expect(c.getByRole("alert")).toHaveTextContent("Impossible de lire les règles"),
    );
    expect(c.queryByRole("button", { name: "Enregistrer" })).toBeNull();
    expect(c.queryByRole("checkbox", { name: "Collection physique" })).toBeNull();
  },
};
